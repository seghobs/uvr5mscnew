import {useEffect} from 'react';

const stopEvent = 'uvr-stop-studio-playback';

export function stopStudioPlayback() {
  document.querySelectorAll<HTMLMediaElement>('audio, video').forEach(media => media.pause());
  window.dispatchEvent(new Event(stopEvent));
}

// Detached media, Web Audio and embedded players own their stop behavior.
export function useStudioPlaybackStop(stop: () => void) {
  useEffect(() => {
    window.addEventListener(stopEvent, stop);
    return () => window.removeEventListener(stopEvent, stop);
  }, [stop]);
}
