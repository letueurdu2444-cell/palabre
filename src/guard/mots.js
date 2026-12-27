'use strict';
/*
 * Propos à caractère sexuel. Deux niveaux : « A » (propos ou sollicitation explicites : avertissement) et
 * « B » (mot cru isolé : message bloqué, sans avertissement). Les mots de santé ou d'éducation (sexe, sexualité, viol,
 * préservatif, sein…) ne sont volontairement pas dans la liste, pour ne jamais empêcher quelqu'un de demander de l'aide.
 */
const A = [
  /\b(fellations?|cunnilingus|sodomi\w*|ejacul\w*|masturb\w*|branlettes?|gang ?bangs?|blow ?jobs?|hand ?jobs?|creampies?|cumshots?|deep ?throat|sextos?|sexting|plans? cul)\b/,
  /\b(me|te|se) (branler?|doigter)\b/, /\bsuce(r|z)? (moi|ma|mon)\b/, /\b(ma|ta|sa) (bite|teub|zigounette)\b/, /\b(te|vous) baiser\b|\bje (te|vous) baise\b(?! la main)|\bbaise(z)? moi\b/,
  /\b(envoie|envoies|envoyer|envoi|envoyez|montre|montrer|montres|send|show|veux|want)\b.{0,25}\b(nudes?|photos? nue?s?|tes seins|ton cul|ta chatte|ta bite|your (tits|boobs|pussy|dick|ass))\b/,
  /\b(suck my|lick my|ride my) (dick|cock|pussy)\b/, /\bfuck me\b/, /\b(tes|ses) (gros )?(seins|nichons) (sont|me|donnent)\b/, /\b(baiser|sucer) (avec )?(toi|une? inconnue?)\b/,
];
/* Injures et appels à la haine racistes ou antisémites : servent à vérifier un signalement, rien n'est bloqué automatiquement. */
const R = [/\b(sales?|putain de|encules? de) (arabes?|noirs?|noires?|juifs?|juives?|blancs?|asiatiques?|gitans?|roms?|musulmans?|africains?|chinois|turcs?|portugais)\b/, /\b(negres?|negresses?|bougnoules?|bamboulas?|youpins?|bicots?|ratons|chinetoques?|niggers?|kikes?)\b/, /\b(morts? aux|a mort les) (juifs|arabes|noirs|musulmans|blancs|roms|gitans)\b/, /\b(sieg heil|heil hitler|white power)\b/, /\bretourne dans ton pays\b/];
const B = [/\b(porn|pornos?|pornographiques?|nudes?|hentai|orgasmes?|gros seins|nichons|horny|onlyfans)\b/];
const SITES = /\b(pornhub|xvideos|xnxx|xhamster|redtube|youporn|chaturbate|brazzers|rule34|nhentai|spankbang|jacquieetmichel\w*|stripchat|livejasmin|tukif|beeg|eporner|tnaflix)\.\w{2,}/;
function flat(t) {
  let s = String(t).normalize('NFKD').replace(/[\u0300-\u036f\u200b-\u200f\u2060\ufeff]/g, '').toLowerCase().replace(/œ/g, 'oe').replace(/[’']/g, ' ');
  s = s.replace(/\S+/g, (w) => (/[a-z]/.test(w) && /[0-9@$!]/.test(w) && !/[/:.]/.test(w) ? w.replace(/[013457@$!]/g, (c) => ({ 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's', '!': 'i' }[c])) : w));
  s = s.replace(/(.)\1{2,}/g, '$1').replace(/\b(?:[a-z][ .*_-]){3,}[a-z]\b/g, (w) => w.replace(/[^a-z]/g, ''));
  return s;
}
const words = (s) => s.replace(/[^\p{L}\p{N}]+/gu, ' ');
module.exports = { check(text) { const s = flat(text), w = words(s); if (SITES.test(s) || A.some((r) => r.test(w))) return 'A'; return B.some((r) => r.test(w)) ? 'B' : ''; }, racist: (t) => { const w = words(flat(t)); return R.some((r) => r.test(w)); }, site: (u) => SITES.test(String(u).toLowerCase()) };
