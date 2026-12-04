// src/lib/dataEvents.js
// A tiny app-wide "something was saved" signal. Pages that change goals,
// budgets or imports call notifyDataChanged(); listeners (like the milestone
// celebrator) re-check without needing a page reload.
export const DATA_CHANGED = 'stride:data-changed'
export const notifyDataChanged = () => window.dispatchEvent(new Event(DATA_CHANGED))
