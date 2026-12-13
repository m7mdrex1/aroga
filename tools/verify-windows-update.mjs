import {createHash,createPublicKey,verify} from 'node:crypto';
import {readFile} from 'node:fs/promises';

const [installer,signaturePath]=process.argv.slice(2);
const config=JSON.parse(await readFile(new URL('../desktop/src-tauri/tauri.conf.json',import.meta.url),'utf8'));
const publicLines=Buffer.from(config.plugins.updater.pubkey,'base64').toString('utf8').split(/\r?\n/);
const publicPacket=Buffer.from(publicLines[1],'base64');
const signatureText=await readFile(signaturePath,'utf8');
const lines=Buffer.from(signatureText.trim(),'base64').toString('utf8').split(/\r?\n/);
const packet=Buffer.from(lines[1],'base64');
const commentPrefix='trusted comment: ';
if (publicPacket.length!==42 || publicPacket.subarray(0,2).toString()!=='Ed' ||
    packet.length!==74 || packet.subarray(0,2).toString()!=='ED' ||
    !publicPacket.subarray(2,10).equals(packet.subarray(2,10)) || !lines[2]?.startsWith(commentPrefix)) {
  throw new Error('The update signature does not use the configured Aroga key.');
}
const key=createPublicKey({key:{kty:'OKP',crv:'Ed25519',x:publicPacket.subarray(10).toString('base64url')},format:'jwk'});
const digest=createHash('blake2b512').update(await readFile(installer)).digest();
const signature=packet.subarray(10);
const signedComment=Buffer.concat([signature,Buffer.from(lines[2].slice(commentPrefix.length))]);
if (!verify(null,digest,key,signature) || !verify(null,signedComment,key,Buffer.from(lines[3],'base64')))
  throw new Error('The installer or its signature was changed after signing.');
