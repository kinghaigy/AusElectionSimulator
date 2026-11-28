/* Thin wrapper over localStorage for settings, the current setup and saved simulations. */
(function (root) {
  'use strict';
  const KEYS = {
    settings: 'aes.settings.v1',
    setup: 'aes.setup.v1',
    history: 'aes.history.v1',
  };

  const DEFAULT_SETTINGS = {
    aliases: { red: 'Red', blue: 'Blue', green: 'Green', orange: 'Orange', other: 'Other' },
    voters: 100000,
    speed: 1,
    continueToTwoCandidate: false,
    autoPlay: true,
  };

  const EXAMPLE_SETUP = {
    obedience: 90,
    seed: '',
    parties: {
      red: { primary: 31, htv: ['red', 'green', 'orange', 'blue'] },
      blue: { primary: 30, htv: ['blue', 'orange', 'red', 'green'] },
      green: { primary: 13, htv: ['green', 'red', 'orange', 'blue'] },
      orange: { primary: 12, htv: ['orange', 'blue', 'red', 'green'] },
    },
  };

  function read(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      console.warn('Could not read', key, e);
      return fallback;
    }
  }

  function write(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (e) {
      console.error('Could not save', key, e);
      return false;
    }
  }

  const clone = (o) => JSON.parse(JSON.stringify(o));

  const Store = {
    DEFAULT_SETTINGS,
    EXAMPLE_SETUP,
    clone,

    getSettings() {
      const s = read(KEYS.settings, {});
      return {
        ...clone(DEFAULT_SETTINGS),
        ...s,
        aliases: { ...DEFAULT_SETTINGS.aliases, ...(s.aliases || {}) },
      };
    },
    saveSettings(s) {
      return write(KEYS.settings, s);
    },

    getSetup() {
      const s = read(KEYS.setup, null);
      if (!s || !s.parties) return clone(EXAMPLE_SETUP);
      return { ...clone(EXAMPLE_SETUP), ...s };
    },
    saveSetup(s) {
      return write(KEYS.setup, s);
    },

    getHistory() {
      const h = read(KEYS.history, []);
      return Array.isArray(h) ? h : [];
    },
    saveHistory(list) {
      return write(KEYS.history, list);
    },
    addHistory(entry) {
      const list = Store.getHistory();
      list.unshift(entry);
      return Store.saveHistory(list);
    },
    updateHistory(id, patch) {
      const list = Store.getHistory().map((e) => (e.id === id ? { ...e, ...patch } : e));
      return Store.saveHistory(list);
    },
    deleteHistory(id) {
      return Store.saveHistory(Store.getHistory().filter((e) => e.id !== id));
    },
  };

  root.AESStore = Store;
})(window);
