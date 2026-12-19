export function listenForAudio(
  page: EventTarget,
  unlock: (event: Event) => void,
) {
  const capture = { capture: true, passive: true };
  function onPointer(event: Event) {
    if (!("pointerType" in event)) return;
    const gesture = event.pointerType === "mouse" ? "pointerdown" : "pointerup";
    if (event.type === gesture) unlock(event);
  }
  page.addEventListener("pointerdown", onPointer, capture);
  page.addEventListener("pointerup", onPointer, capture);
  page.addEventListener("touchend", unlock, capture);
}

type AudioDevice = Navigator & { audioSession?: { type: string } };

export function setPlayback(active: boolean) {
  const device: AudioDevice = navigator;
  if (!device.maxTouchPoints) return false;
  try {
    const session = device.audioSession;
    if (session?.type !== (active ? "auto" : "playback")) return false;
    session.type = active ? "playback" : "auto";
    return active;
  } catch (error) {
    console.warn("Corgi Rush audio session", error);
    return false;
  }
}
