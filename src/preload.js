const { contextBridge, ipcRenderer } = require('electron');

const on = (channel) => (cb) => {
  const handler = (_e, payload) => cb(payload);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
};

contextBridge.exposeInMainWorld('lymo', {
  // pet window
  onGeometry: on('geometry'),
  onClipboard: on('clipboard'),
  onHover: on('hover'),
  onSettings: on('settings'),
  setPetBox: (box) => ipcRenderer.send('pet-box', box),
  setGrabInput: (on_) => ipcRenderer.send('grab-input', on_),
  debug: (line) => ipcRenderer.send('debug', line),

  // settings
  getSettings: () => ipcRenderer.invoke('get-settings'),
  setSettings: (patch) => ipcRenderer.send('set-settings', patch),
  resetSettings: () => ipcRenderer.send('reset-settings'),
  openSettings: () => ipcRenderer.send('open-settings'),

  // windows
  openPanel: (name) => ipcRenderer.send('open-panel', name),
  closeWindow: () => ipcRenderer.send('close-window'),
  togglePet: () => ipcRenderer.send('toggle-pet'),

  // clipboard history
  getClipboardHistory: () => ipcRenderer.invoke('get-clipboard-history'),
  restoreClipboard: (id) => ipcRenderer.invoke('restore-clipboard', id),
  clearClipboardHistory: () => ipcRenderer.send('clear-clipboard-history'),
  onClipboardHistory: on('clipboard-history'),

  // pomodoro
  getPomodoro: () => ipcRenderer.invoke('get-pomodoro'),
  pomodoro: (action) => ipcRenderer.send('pomodoro', action),
  onPomodoro: on('pomodoro'),
  onPomodoroEvent: on('pomodoro-event'),

  // reminders
  getReminders: () => ipcRenderer.invoke('get-reminders'),
  addReminder: (text, at) => ipcRenderer.invoke('add-reminder', { text, at }),
  cancelReminder: (id) => ipcRenderer.send('cancel-reminder', id),
  onReminders: on('reminders'),
  onReminderFire: on('reminder-fire'),

  // let a panel put words in the pet's mouth
  petSay: (text, mood) => ipcRenderer.send('pet-say', { text, mood }),
  onPetSay: on('pet-say'),

  // mood
  setMood: (mood) => ipcRenderer.send('mood', mood),
  getMood: () => ipcRenderer.invoke('get-mood'),
  onMood: on('mood'),

  // notifications from other apps
  notify: (title, body) => ipcRenderer.invoke('notify', { title, body }),
  onNotification: on('notification'),

  // water / posture nudges
  onHealth: on('health'),

  // top edges of real application windows
  onWindows: on('windows'),
});
