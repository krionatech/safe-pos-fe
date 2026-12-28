# POS offline and printer setup

## Offline order behavior

The POS stores order drafts and uniquely identified actions in IndexedDB before background synchronization. Do not clear browser site data, uninstall the PWA, or clear IndexedDB while unsynchronized actions are pending. The app upgrades the existing IndexedDB schema in place; it does not intentionally delete pending orders or payments.

An empty table with no sent kitchen ticket is Free. A table with bill lines or a kitchen ticket remains occupied. Printing a bill does not close the order. Payment closes the order and frees the table.

## Windows printer with QZ Tray

1. Install and start QZ Tray on the Windows POS computer.
2. Install the thermal printer in Windows and print a Windows test page.
3. Set the POS printer connection to QZ Tray and select the exact Windows printer name.
4. Configure the backend's `QZ_CERTIFICATE_FILE` and `QZ_PRIVATE_KEY_FILE` settings as described in `README-SILENT-PRINTING.md`.
5. Keep the private signing key on the backend only. Do not use unsigned/allow-all QZ security in production.

QZ Tray must run on the same computer that owns the printer. A website opened on a phone cannot connect to QZ Tray running on a different computer through `localhost`.

## Offline printing limitation

Local printer transport does not require internet, but QZ silent-print signing requires the configured signing endpoint. If the cloud API is unreachable, a local on-premises/LAN signing endpoint is required for silent printing. Do not copy the private key into the PWA to work around this limitation.

## Android

The Android local helper is separate from QZ Tray and must be installed on the Android device. A mobile browser/PWA cannot silently print to arbitrary USB, Bluetooth, or LAN printers by itself. Validate the specific Android version, printer driver, and hotspot/client-isolation behavior on the actual device.
