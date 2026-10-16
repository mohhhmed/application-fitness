/**
 * Génère mobile/qr-code.png : le QR code à scanner avec Expo Go.
 *
 * Le QR code affiché dans le terminal est souvent illisible (notamment dans
 * VS Code, à cause de l'espacement entre les lignes) : l'image, elle, se scanne
 * toujours.
 */
const path = require('path');
const QRCode = require('qrcode');

const host = process.env.REACT_NATIVE_PACKAGER_HOSTNAME || '127.0.0.1';
const url = `exp://${host}:8081`;
const output = path.resolve(__dirname, '..', 'qr-code.png');

QRCode.toFile(output, url, { width: 500, margin: 4 }, (error) => {
  if (error) {
    console.error('Impossible de générer le QR code :', error);
    process.exit(1);
  }
  console.log(`\n› QR code Expo Go : ouvre le fichier mobile/qr-code.png et scanne-le`);
  console.log(`› Ou tape cette adresse dans Safari / Expo Go : ${url}\n`);
});
