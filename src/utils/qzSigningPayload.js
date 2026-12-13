export function serializeQzSigningPayload(message) {
  if (!message || typeof message.call !== 'string' || !message.call) {
    throw new Error('Permintaan QZ Tray tidak valid.');
  }
  if (message.timestamp === undefined) message.timestamp = Date.now();

  const arrayToJSON = Array.prototype.toJSON;
  if (arrayToJSON) delete Array.prototype.toJSON;
  try {
    return JSON.stringify({
      call: message.call,
      params: message.params,
      timestamp: message.timestamp
    }, (key, value) => key === 'promise' ? undefined : value);
  } finally {
    if (arrayToJSON) Array.prototype.toJSON = arrayToJSON;
  }
}
