import qz from 'qz-tray';
import { env } from '@/lib/env';
import { tokenStore } from '@/lib/auth/tokenStore';

let securityConfigured = false;
let connectionAttempt: Promise<typeof qz> | null = null;
let reconnectTimer: number | null = null;
let reconnectAttempts = 0;

function scheduleReconnect() {
  if (typeof window === 'undefined' || reconnectTimer !== null || reconnectAttempts >= 10) return;
  const delay = Math.min(1000 * (2 ** reconnectAttempts), 15000);
  reconnectTimer = window.setTimeout(() => {
    reconnectTimer = null;
    if (qz?.websocket?.isActive?.()) { reconnectAttempts = 0; return; }
    reconnectAttempts += 1;
    void connectQZ().then(() => { reconnectAttempts = 0; }).catch(() => scheduleReconnect());
  }, delay);
}


function configureQZSecurity() {
  if (securityConfigured) return;

  qz.security.setCertificatePromise(
    (resolve: (certificate: string) => void, reject: (error: Error) => void) => {
      fetch(`${env.apiUrl}/print/certificate`, {
        cache: 'no-store',
      })
        .then(async (response) => {
          if (!response.ok) {
            throw new Error('Printer security certificate is unavailable.');
          }

          resolve(await response.text());
        })
        .catch(reject);
    },
    { rejectOnFailure: true }
  );

  qz.security.setSignatureAlgorithm('SHA512');

  // IMPORTANT: QZ expects this callback to return
  // a function receiving resolve and reject.
  qz.security.setSignaturePromise((request: string) => {
    return (
      resolve: (signature: string) => void,
      reject: (error: Error) => void
    ) => {
      const token = tokenStore.get();

      if (!token) {
        reject(
          new Error('Your POS session needs to be refreshed before printing.')
        );
        return;
      }

      fetch(`${env.apiUrl}/print/sign`, {
        method: 'POST',
        cache: 'no-store',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ request }),
      })
        .then(async (response) => {
          if (!response.ok) {
            throw new Error(
              response.status === 401
                ? 'Your POS session needs to be refreshed before printing.'
                : 'Printer security check failed.'
            );
          }

          const signature = (await response.text()).trim();

          if (!signature) {
            throw new Error('Printer security check returned an empty signature.');
          }

          resolve(signature);
        })
        .catch((error) => {
          reject(
            error instanceof Error
              ? error
              : new Error('Unable to sign printer request.')
          );
        });
    };
  });

  qz.websocket.setClosedCallbacks(() => {
    connectionAttempt = null;
    scheduleReconnect();
  });

  qz.websocket.setErrorCallbacks(() => {
    connectionAttempt = null;
    scheduleReconnect();
  });

  securityConfigured = true;
}


export function connectQZ(): Promise<typeof qz> {
  configureQZSecurity();
  if (qz.websocket.isActive()) return Promise.resolve(qz);
  if (connectionAttempt) return connectionAttempt;

  connectionAttempt = qz.websocket.connect({ retries: 4, delay: 1 })
    .then(() => { reconnectAttempts = 0; return qz; })
    .catch((error: unknown) => {
      connectionAttempt = null;
      throw error instanceof Error ? error : new Error('Unable to connect to QZ Tray. Check that it is running on this device.');
    });
  return connectionAttempt!;
}

export async function disconnectQZ() {
  if (!qz.websocket.isActive()) return;
  await qz.websocket.disconnect();
  connectionAttempt = null;
}
