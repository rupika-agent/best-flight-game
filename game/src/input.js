// Ridgeline Run — keyboard and mouse input.
// Arrow keys pitch and bank, W/S work the throttle, the mouse steers gently
// toward where it points, and Enter / click / R / P / 1-3 drive the screens.
export function createInput(canvas) {
  const keys = new Set();
  const state = {
    mouseX: 0.5,
    mouseY: 0.5,
    mouseActive: false,
    clicked: false,
    pressed: new Set(),
  };

  const KEYMAP = {
    ArrowUp: 'pitchUp',
    ArrowDown: 'pitchDown',
    ArrowLeft: 'bankLeft',
    ArrowRight: 'bankRight',
    KeyW: 'throttleUp',
    KeyS: 'throttleDown',
    Enter: 'start',
    KeyR: 'restart',
    KeyP: 'pause',
    Digit1: 'mission1',
    Digit2: 'mission2',
    Digit3: 'mission3',
    KeyM: 'mute',
  };

  window.addEventListener('keydown', (event) => {
    const action = KEYMAP[event.code];
    if (!action) return;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) {
      event.preventDefault();
    }
    if (!keys.has(action)) state.pressed.add(action);
    keys.add(action);
  });
  window.addEventListener('keyup', (event) => {
    const action = KEYMAP[event.code];
    if (action) keys.delete(action);
  });
  window.addEventListener('blur', () => keys.clear());

  canvas.addEventListener('mousemove', (event) => {
    const rect = canvas.getBoundingClientRect();
    state.mouseX = (event.clientX - rect.left) / rect.width;
    state.mouseY = (event.clientY - rect.top) / rect.height;
    state.mouseActive = true;
  });
  canvas.addEventListener('mousedown', () => {
    state.clicked = true;
  });

  function controls() {
    const pitch = (keys.has('pitchUp') ? 1 : 0) - (keys.has('pitchDown') ? 1 : 0)
      + (state.mouseActive ? (0.5 - state.mouseY) * 0.7 : 0);
    const bank = (keys.has('bankRight') ? 1 : 0) - (keys.has('bankLeft') ? 1 : 0)
      + (state.mouseActive ? (state.mouseX - 0.5) * 1.1 : 0);
    const throttle = (keys.has('throttleUp') ? 1 : 0) - (keys.has('throttleDown') ? 1 : 0);
    return {
      pitch: Math.max(-1, Math.min(1, pitch)),
      bank: Math.max(-1, Math.min(1, bank)),
      throttle,
    };
  }

  function consume(action) {
    if (!state.pressed.has(action)) return false;
    state.pressed.delete(action);
    return true;
  }

  function consumeClick() {
    if (!state.clicked) return false;
    state.clicked = false;
    return true;
  }

  return { keys, state, controls, consume, consumeClick };
}
