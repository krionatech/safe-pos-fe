# Silent POS receipt printing

The Windows desktop path uses QZ Tray. The frontend connects to QZ Tray on the same computer, discovers the configured operating-system printer, and sends the receipt directly without opening the browser print dialog.

## Backend signing setup

Configure the backend service with:

- `QZ_CERTIFICATE_FILE`: path to QZ's public `digital-certificate.txt`.
- `QZ_PRIVATE_KEY_FILE`: path to the matching RSA private PEM key.

The backend implements `GET /api/print/certificate` and authenticated `POST /api/print/sign`. The private key must remain on the backend and must never be placed in `NEXT_PUBLIC_*`, the browser bundle, or the public folder. The signing key must be 2048-bit and the certificate must be trusted by the QZ Tray installation. The certificate can be renewed according to the QZ support plan.

The frontend automatically retries the QZ WebSocket connection on initial connection and after an unexpected disconnect. A print command is not automatically resent after an uncertain failure because that could print the same receipt twice. The cashier can explicitly choose **Print again**; this retry does not create another payment or close the order.

## Offline behavior

QZ Tray talks to the local printer over the device's local environment, so internet access is not needed for the printer connection itself. However, silent printing still needs the certificate and per-command signature. If the configured API is hosted in the cloud and the internet is completely unavailable, the signing endpoint cannot be reached. For silent printing during a full internet outage, deploy the signing endpoint on a reachable on-premises/LAN backend. Do not put the private key in the browser or enable unsigned/allow-all printing. Browser print dialog fallback is not silent.

## Android

The existing Android local helper integration remains a separate device-side option. The helper must be installed and configured on the Android device and the printer must be reachable on the same local network.
