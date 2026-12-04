// Load the messaging SDK only when someone uses notifications.
let client;
async function messagingClient(config) {
  if (client) return client;
  const [app, sdk] = await Promise.all([
    import('https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js'),
    import('https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging.js')
  ]);
  if (!(await sdk.isSupported())) throw new Error('unsupported');
  const messaging = sdk.getMessaging(app.initializeApp(config, 'web-push'));
  sdk.onMessage(messaging, payload => window.dispatchEvent(new CustomEvent('task-notification', {
    detail: [payload.notification?.title, payload.notification?.body].filter(Boolean).join(' - ')
  })));
  client = { sdk, messaging };
  return client;
}

async function tokenOptions(config, vapidKey) {
  const script = '/firebase-messaging-sw.js?' + new URLSearchParams(config);
  const registration = await navigator.serviceWorker.register(script, { scope: '/firebase-cloud-messaging-push-scope/' });
  return { serviceWorkerRegistration: registration, vapidKey: vapidKey || undefined };
}

window.taskPush = {
  listen: messagingClient,
  async enable(config, vapidKey) {
    if (await Notification.requestPermission() !== 'granted') throw new Error('permission');
    return this.token(config, vapidKey);
  },
  async token(config, vapidKey) {
    const { sdk, messaging } = await messagingClient(config);
    return sdk.getToken(messaging, await tokenOptions(config, vapidKey));
  },
  async disable(config, vapidKey) {
    const { sdk, messaging } = await messagingClient(config);
    await sdk.getToken(messaging, await tokenOptions(config, vapidKey));
    return sdk.deleteToken(messaging);
  }
};
window.dispatchEvent(new Event('task-push-ready'));
