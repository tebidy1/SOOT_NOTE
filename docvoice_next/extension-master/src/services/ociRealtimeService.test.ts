import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { apiClient } from './apiClient'
import { ociRealtimeService } from './ociRealtimeService'
import { useRecordingStore } from '../store/recordingStore'

// The Oracle endpoint is the only thing faked: a socket the test can drive.
class FakeSocket {
  static OPEN = 1
  static last: FakeSocket
  readyState = 1
  binaryType = ''
  onopen: (() => void) | null = null
  onmessage: ((e: { data: string }) => void) | null = null
  onclose: ((e: { code: number; reason: string }) => void) | null = null
  onerror: (() => void) | null = null
  constructor(public url: string) { FakeSocket.last = this }
  send() {}
  close() {}
  receive(message: object) { this.onmessage?.({ data: JSON.stringify(message) }) }
  drop(code = 1006) { this.readyState = 3; this.onclose?.({ code, reason: '' }) }
}

const status = () => useRecordingStore.getState().realtimeStatus

async function startLiveSession() {
  useRecordingStore.getState().startRecording()
  await ociRealtimeService.startTranscription({} as MediaStream)
  FakeSocket.last.onopen?.()
  FakeSocket.last.receive({ event: 'CONNECT' })
  expect(status()).toBe('authenticated')
}

describe('ociRealtimeService when the live connection drops', () => {
  beforeEach(() => {
    vi.stubGlobal('WebSocket', FakeSocket)
    for (const level of ['log', 'warn', 'error'] as const) vi.spyOn(console, level).mockImplementation(() => {})
    vi.spyOn(apiClient, 'getOracleToken').mockResolvedValue({
      success: true,
      data: { token: 't', region: 'r', compartmentId: 'c' },
    } as any)
  })

  afterEach(async () => {
    ociRealtimeService.stopTranscription()
    // stopTranscription warms the next token; let that settle while still mocked.
    await ociRealtimeService.prefetchToken()
    useRecordingStore.getState().clearRecording()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('reports the session as unavailable when the socket closes mid-dictation', async () => {
    await startLiveSession()
    FakeSocket.last.drop()
    expect(status()).toBe('unavailable')
  })

  it('keeps the failure visible after the doctor stops recording', async () => {
    await startLiveSession()
    FakeSocket.last.drop()
    ociRealtimeService.stopTranscription()
    expect(status()).toBe('unavailable')
  })

  it('returns to idle after a healthy session is stopped', async () => {
    await startLiveSession()
    ociRealtimeService.stopTranscription()
    expect(status()).toBe('idle')
  })

  it('keeps the text heard before the drop', async () => {
    await startLiveSession()
    FakeSocket.last.receive({ event: 'RESULT', transcriptions: [{ isFinal: true, transcription: 'chest pain' }] })
    FakeSocket.last.drop()
    expect(useRecordingStore.getState().finalTranscript).toBe('chest pain')
  })
})
