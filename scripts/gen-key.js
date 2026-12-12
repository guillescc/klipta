import crypto from 'node:crypto';

console.log('Copiá esta línea a tu configuración (.env o variables del hosting). Guardala también en un gestor de contraseñas:');
console.log(`DATA_KEY=${crypto.randomBytes(48).toString('base64url')}`);
console.log('\nSi perdés DATA_KEY no se pueden descifrar los 2FA de los administradores (habría que ejecutar "reset" para cada uno).');
