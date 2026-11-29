import { encryptPayload } from '/home/claude/maxwell-hoca/worker/worker.js';
const d=(s)=>Uint8Array.from(Buffer.from(s,'base64url'));
const asPub=d('BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8');
const jwk={kty:'EC',crv:'P-256',d:'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',x:Buffer.from(asPub.slice(1,33)).toString('base64url'),y:Buffer.from(asPub.slice(33)).toString('base64url')};
const priv=await crypto.subtle.importKey('jwk',jwk,{name:'ECDH',namedCurve:'P-256'},true,['deriveBits']);
const pub=await crypto.subtle.importKey('raw',asPub,{name:'ECDH',namedCurve:'P-256'},true,[]);
const out=await encryptPayload(new TextEncoder().encode('When I grow up, I want to be a watermelon'),
  d('BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4'), d('BTBZMqHH6r4Tts7J_aSIgg'),
  {asKeyPair:{privateKey:priv,publicKey:pub},salt:d('DGv6ra1nlYgDCS1FRnbzlw')});
const exp='DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN';
const got=Buffer.from(out).toString('base64url');
console.log(got===exp?'PASS RFC 8291 test vector matches exactly':'FAIL\n'+got+'\n'+exp);
