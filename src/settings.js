// Choices about this computer and about new projects. They are not part of a project.
const KEY = 'blockout-settings', BASE = { tracking: 'auto', cores: 0, encoder: 'auto', size: '1280x720', fps: 24, target: 'none', length: 5, mic: '', count: 3, store: 10, wizard: true };
export const settings = { ...BASE };
try { Object.assign(settings, JSON.parse(localStorage.getItem(KEY)) || {}); } catch { /* first run */ }
export function saveSettings(d) { Object.assign(settings, d); try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* kept until the app closes */ } }
