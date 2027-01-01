import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { App } from './App';
import { InlineTranslationManager } from './inline-manager';
import { INLINE_MESSAGE_CSS, SHADOW_UI_CSS } from './styles';

const HOST_ID = 'wa-ai-root';
const INLINE_STYLE_ID = 'wa-ai-inline-styles';

function mount() {
  // Prevent double injection on CDP re-evaluate or navigation
  if (document.getElementById(HOST_ID)) {
    return;
  }

  // Inject scoped CSS for inline message translations inside WhatsApp bubbles
  if (!document.getElementById(INLINE_STYLE_ID)) {
    const styleEl = document.createElement('style');
    styleEl.id = INLINE_STYLE_ID;
    styleEl.textContent = INLINE_MESSAGE_CSS;
    document.head.appendChild(styleEl);
  }

  // Create Shadow DOM host for toolbar, popovers, contact prefs, and Settings modal
  const host = document.createElement('div');
  host.id = HOST_ID;
  host.style.position = 'fixed';
  host.style.top = '0';
  host.style.left = '0';
  host.style.width = '0';
  host.style.height = '0';
  host.style.zIndex = '2147483000';
  host.style.pointerEvents = 'none';
  document.body.appendChild(host);

  const shadow = host.attachShadow({ mode: 'open' });
  const shadowStyle = document.createElement('style');
  shadowStyle.textContent = SHADOW_UI_CSS;
  shadow.appendChild(shadowStyle);

  const appMount = document.createElement('div');
  shadow.appendChild(appMount);

  const manager = new InlineTranslationManager();
  const root: Root = createRoot(appMount);
  root.render(
    <React.StrictMode>
      <App manager={manager} />
    </React.StrictMode>,
  );

  // Clean teardown when companion daemon shuts down
  window.__waAiUnmount = () => {
    try {
      manager.clearAll();
      root.unmount();
      host.remove();
      document.getElementById(INLINE_STYLE_ID)?.remove();
    } catch {
      // ignore cleanup errors
    }
  };
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', mount, { once: true });
} else {
  mount();
}
