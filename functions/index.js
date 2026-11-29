// Maxwell Hoca · oda bildirimi
// Tetikleyici: Firestore "status/{uid}" belgesi yazıldığında (Cloud Run functions, Eventarc).
// Biri "çalışıyor" durumuna YENİ geçtiyse (moladan dönüş değil), diğer üyelerin cihazlarına bildirim gider.
// Konu (ne çalıştığı) hiçbir zaman gönderilmez.
const functions = require('@google-cloud/functions-framework');
const admin = require('firebase-admin');
const { google } = require('@google/events/cloud/firestore/v1/data');

admin.initializeApp();
const db = admin.firestore();

const OWNER = 'raslanelehmed@gmail.com';
const SITE = 'https://raslanelehmed-ai.github.io/maxwell-hoca/';
const THROTTLE_MS = 20 * 60 * 1000; // aynı kişi için en fazla 20 dakikada bir
const ACTIVE = ['calisiyor', 'mola', 'soru'];

const TEXT = {
  tr: (n) => ({ title: `📚 ${n} çalışmaya başladı`, body: 'Çalışma odasına gel, birlikte çalışın.' }),
  en: (n) => ({ title: `📚 ${n} started studying`, body: 'Join the study room and study together.' }),
  ar: (n) => ({ title: `📚 ${n} بدأ الدراسة`, body: 'تعال إلى غرفة الدراسة وادرسوا معاً.' }),
};

function stateOf(doc) {
  const f = doc && doc.fields;
  return (f && f.state && f.state.stringValue) || '';
}

functions.cloudEvent('odaBildirimi', async (cloudEvent) => {
  const ev = google.events.cloud.firestore.v1.DocumentEventData.decode(cloudEvent.data);
  const after = ev.value;
  if (!after || !after.name) return;
  if (stateOf(after) !== 'calisiyor') return;
  if (ACTIVE.includes(stateOf(ev.oldValue))) return; // moladan/sorudan dönüş: bildirim yok

  const uid = after.name.split('/').pop();

  // Sıklık sınırı
  const metaRef = db.doc(`pushMeta/${uid}`);
  const allowed = await db.runTransaction(async (t) => {
    const m = await t.get(metaRef);
    const last = (m.exists && m.get('lastAt')) || 0;
    if (Date.now() - last < THROTTLE_MS) return false;
    t.set(metaRef, { lastAt: Date.now() });
    return true;
  });
  if (!allowed) return;

  const [membersSnap, profSnap] = await Promise.all([db.doc('room/members').get(), db.doc(`profiles/${uid}`).get()]);
  const ids = new Set((membersSnap.exists && membersSnap.get('ids')) || []);
  const emails = ((membersSnap.exists && membersSnap.get('emails')) || []).map((e) => String(e).toLowerCase());
  const prof = profSnap.exists ? profSnap.data() : {};
  const myMail = String(prof.email || '').toLowerCase();

  // Başlatan kişi gerçekten oda üyesi mi?
  if (!ids.has(uid) && !emails.includes(myMail) && myMail !== OWNER) return;

  // Alıcılar: id listesi + e-postayla eklenenler + oda sahibi
  const lookup = emails.concat([OWNER]);
  for (let i = 0; i < lookup.length; i += 30) {
    const q = await db.collection('profiles').where('email', 'in', lookup.slice(i, i + 30)).get();
    q.forEach((d) => ids.add(d.id));
  }
  ids.delete(uid);
  if (!ids.size) return;

  const refs = [...ids].map((id) => db.doc(`pushTokens/${id}`));
  const snaps = await db.getAll(...refs);
  const name = String(prof.name || '').trim().split(/\s+/)[0] || 'Bir arkadaşın';

  const byLang = {};
  const owner = {};
  snaps.forEach((s) => {
    if (!s.exists) return;
    const lang = ['tr', 'en', 'ar'].includes(s.get('lang')) ? s.get('lang') : 'tr';
    (s.get('tokens') || []).forEach((tok) => {
      (byLang[lang] = byLang[lang] || []).push(tok);
      owner[tok] = s.id;
    });
  });

  const dead = [];
  for (const [lang, tokens] of Object.entries(byLang)) {
    const txt = TEXT[lang](name);
    for (let i = 0; i < tokens.length; i += 500) {
      const chunk = tokens.slice(i, i + 500);
      const res = await admin.messaging().sendEachForMulticast({
        tokens: chunk,
        data: { title: txt.title, body: txt.body, url: SITE, tag: `oda-${uid}` },
        webpush: { headers: { Urgency: 'high', TTL: '1800' } },
      });
      res.responses.forEach((r, j) => {
        const code = r.error && r.error.code;
        if (code === 'messaging/registration-token-not-registered' || code === 'messaging/invalid-registration-token') dead.push(chunk[j]);
      });
    }
  }
  // Geçersiz cihazları temizle
  await Promise.all(dead.map((tok) => db.doc(`pushTokens/${owner[tok]}`).update({
    tokens: admin.firestore.FieldValue.arrayRemove(tok),
  }).catch(() => {})));
  console.log(`oda bildirimi: ${uid} -> ${Object.values(byLang).flat().length} cihaz, ${dead.length} geçersiz`);
});
