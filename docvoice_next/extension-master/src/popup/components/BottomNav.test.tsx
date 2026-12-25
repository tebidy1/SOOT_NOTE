import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import BottomNav from './BottomNav'
import { audioRecordingService } from '../../services/audioRecordingService'
import { useRecordingStore } from '../../store/recordingStore'

// Unrelated children that load their own data.
vi.mock('./ProfileMenu', () => ({ default: () => null }))
vi.mock('./TemplateSelectionSheet', () => ({ default: () => null }))
vi.mock('./ListeningModeView', () => ({ default: () => null }))

async function stopWithStatus(realtimeStatus: 'authenticated' | 'unavailable') {
  useRecordingStore.setState({ isRecording: true, realtimeStatus })
  await act(async () => { render(<MemoryRouter><BottomNav activeRoute="record" /></MemoryRouter>) })
  await act(async () => { fireEvent.click(screen.getByLabelText('Stop Recording')) })
}

describe('BottomNav when recording is stopped', () => {
  beforeEach(() => {
    Object.defineProperty(navigator, 'permissions', {
      configurable: true,
      value: { query: () => Promise.resolve({ state: 'granted' }) },
    })
    vi.spyOn(audioRecordingService, 'stopRecording').mockResolvedValue(new Blob())
  })
  afterEach(() => {
    vi.restoreAllMocks()
    useRecordingStore.getState().clearRecording()
  })

  it('warns that the note may be incomplete if live transcription dropped', async () => {
    await stopWithStatus('unavailable')
    expect(screen.getByText(/may be incomplete/i)).toBeInTheDocument()
  })

  it('shows no warning after a healthy recording', async () => {
    await stopWithStatus('authenticated')
    expect(screen.queryByText(/may be incomplete/i)).toBeNull()
  })
})
