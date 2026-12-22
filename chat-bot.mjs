// Sena Bhai chat auto-reply bot. Answers Player messages inside the in-app chat at once, in the language
// the Player wrote in (Indian scripts or English letters). "Hi" opens a menu: 1 New account, 2 Refills,
// 3 Withdraws, 4 Any other issues, 5 Help. Refills and withdraws are points requests handed to the Admin
// (points only, no money). Unanswered messages are handed over to the Admin. Bot messages are marked as
// automatic replies. It never sends WhatsApp messages. Admins can edit the questions and answers per language.
import { FLOW } from './bot-texts.mjs';
export { FLOW };
export const BOT_ID = '~bot', MAX_FAQ = 20;
export const LANGS = { en: 'English', te: 'తెలుగు', 'te-latn': 'Telugu (English letters)', hi: 'हिन्दी', 'hi-latn': 'Hindi (English letters)', ta: 'தமிழ்', kn: 'ಕನ್ನಡ', ml: 'മലയാളം', bn: 'বাংলা', mr: 'मराठी', gu: 'ગુજરાતી' };
const FALLBACK = { 'te-latn': ['te', 'en'], 'hi-latn': ['hi', 'en'], mr: ['hi', 'en'] };
export const pick = (map, lang) => { if (!map || typeof map !== 'object') return ''; for (const l of [lang, ...(FALLBACK[lang] || []), 'en']) if (map[l]) return map[l]; return Object.values(map)[0] || ''; };

export const DEFAULT_FAQ = [
 {
  "id": "login",
  "k": [
   "login",
   "log in",
   "sign in",
   "signin",
   "open avvatledu",
   "open kavatledu",
   "లాగిన్",
   "लॉगिन",
   "लॉग इन",
   "லாகின்",
   "ಲಾಗಿನ್",
   "ലോഗിൻ",
   "লগইন",
   "લોગિન"
  ],
  "q": {
   "en": "How do I log in?",
   "te": "లాగిన్ ఎలా?",
   "te-latn": "Login ela?",
   "hi": "लॉगिन कैसे करें?",
   "hi-latn": "Login kaise karein?",
   "ta": "எப்படி லாகின் செய்வது?",
   "kn": "ಲಾಗಿನ್ ಹೇಗೆ?",
   "ml": "എങ്ങനെ ലോഗിൻ ചെയ്യാം?",
   "bn": "কীভাবে লগইন করব?",
   "mr": "लॉगिन कसे करायचे?",
   "gu": "લોગિન કેવી રીતે કરવું?"
  },
  "a": {
   "en": "Enter the Login ID and password from your Admin and tap Login. On a new phone a WhatsApp code appears: tap “Send code on WhatsApp”, press Send, and the page opens once your Admin approves.",
   "te": "మీ అడ్మిన్ ఇచ్చిన Login ID, పాస్‌వర్డ్ వేసి Login నొక్కండి. కొత్త ఫోన్‌లో WhatsApp కోడ్ వస్తుంది: “Send code on WhatsApp” నొక్కి, WhatsAppలో Send నొక్కండి. మీ అడ్మిన్ ఆమోదించగానే పేజీ తెరుచుకుంటుంది.",
   "te-latn": "Mee Admin ichina Login ID, password vesi Login nokkandi. Kotha phone lo WhatsApp code vasthundi: “Send code on WhatsApp” nokki, WhatsApp lo Send nokkandi. Mee Admin approve cheyagane page open avuthundi.",
   "hi": "अपने एडमिन से मिला Login ID और पासवर्ड डालकर Login दबाएँ। नए फ़ोन पर WhatsApp कोड आएगा: “Send code on WhatsApp” दबाएँ, WhatsApp में Send दबाएँ, और एडमिन के मंज़ूर करते ही पेज खुल जाएगा।",
   "hi-latn": "Apne Admin se mila Login ID aur password daalkar Login dabaiye. Naye phone par WhatsApp code aayega: “Send code on WhatsApp” dabaiye, WhatsApp mein Send dabaiye, Admin ke approve karte hi page khul jayega.",
   "ta": "உங்கள் அட்மின் கொடுத்த Login ID, கடவுச்சொல்லை உள்ளிட்டு Login அழுத்துங்கள். புதிய போனில் WhatsApp குறியீடு வரும்: “Send code on WhatsApp” அழுத்தி, WhatsApp-ல் Send அழுத்துங்கள். அட்மின் ஒப்புதல் அளித்ததும் பக்கம் திறக்கும்.",
   "kn": "ನಿಮ್ಮ ಅಡ್ಮಿನ್ ನೀಡಿದ Login ID ಮತ್ತು ಪಾಸ್‌ವರ್ಡ್ ನಮೂದಿಸಿ Login ಒತ್ತಿ. ಹೊಸ ಫೋನ್‌ನಲ್ಲಿ WhatsApp ಕೋಡ್ ಬರುತ್ತದೆ: “Send code on WhatsApp” ಒತ್ತಿ, WhatsApp‌ನಲ್ಲಿ Send ಒತ್ತಿ. ಅಡ್ಮಿನ್ ಅನುಮೋದಿಸಿದ ತಕ್ಷಣ ಪುಟ ತೆರೆಯುತ್ತದೆ.",
   "ml": "നിങ്ങളുടെ അഡ്മിൻ നൽകിയ Login ID, പാസ്‌വേഡ് നൽകി Login അമർത്തുക. പുതിയ ഫോണിൽ WhatsApp കോഡ് വരും: “Send code on WhatsApp” അമർത്തി WhatsApp-ൽ Send അമർത്തുക. അഡ്മിൻ അംഗീകരിച്ചാൽ പേജ് തുറക്കും.",
   "bn": "আপনার অ্যাডমিনের দেওয়া Login ID ও পাসওয়ার্ড দিয়ে Login চাপুন। নতুন ফোনে WhatsApp কোড আসবে: “Send code on WhatsApp” চাপুন, WhatsApp-এ Send চাপুন, অ্যাডমিন অনুমোদন দিলেই পেজ খুলবে।",
   "mr": "तुमच्या ॲडमिनने दिलेला Login ID आणि पासवर्ड टाकून Login दाबा. नवीन फोनवर WhatsApp कोड येईल: “Send code on WhatsApp” दाबा, WhatsApp मध्ये Send दाबा, ॲडमिनने मंजूर करताच पेज उघडेल.",
   "gu": "તમારા એડમિને આપેલ Login ID અને પાસવર્ડ નાખીને Login દબાવો. નવા ફોન પર WhatsApp કોડ આવશે: “Send code on WhatsApp” દબાવો, WhatsAppમાં Send દબાવો, એડમિન મંજૂર કરે એટલે પેજ ખુલશે."
  }
 },
 {
  "id": "points",
  "k": [
   "point",
   "points",
   "balance",
   "recharge",
   "credit",
   "పాయింట్",
   "పాయింట్లు",
   "పాయింట్స్",
   "बैलेंस",
   "पॉइंट",
   "பாயிண்ட்",
   "ಪಾಯಿಂಟ್",
   "പോയിന്റ്",
   "পয়েন্ট",
   "પોઇન્ટ"
  ],
  "q": {
   "en": "How do I get points?",
   "te": "పాయింట్లు ఎలా వస్తాయి?",
   "te-latn": "Points ela vasthayi?",
   "hi": "पॉइंट्स कैसे मिलेंगे?",
   "hi-latn": "Points kaise milenge?",
   "ta": "பாயிண்ட்கள் எப்படி கிடைக்கும்?",
   "kn": "ಪಾಯಿಂಟ್ ಹೇಗೆ ಸಿಗುತ್ತದೆ?",
   "ml": "പോയിന്റ് എങ്ങനെ കിട്ടും?",
   "bn": "পয়েন্ট কীভাবে পাব?",
   "mr": "पॉइंट्स कसे मिळतील?",
   "gu": "પોઇન્ટ્સ કેવી રીતે મળશે?"
  },
  "a": {
   "en": "Points are free demo points and only your Admin can add them. Ask here (or say Hi and choose Refills) and your Admin will add them. Points have no cash value and cannot be bought, sold or transferred.",
   "te": "పాయింట్లు ఉచిత డెమో పాయింట్లు, మీ అడ్మిన్ మాత్రమే వాటిని జోడించగలరు. ఇక్కడ అడగండి (లేదా Hi అని రాసి Refills ఎంచుకోండి), మీ అడ్మిన్ జోడిస్తారు. పాయింట్లకు డబ్బు విలువ లేదు; కొనడం, అమ్మడం, బదిలీ చేయడం కుదరదు.",
   "te-latn": "Points free demo points, mee Admin matrame add cheyagalaru. Ikkada adagandi (leda Hi ani rasi Refills select cheyandi), mee Admin add chestharu. Points ki dabbu viluva ledu; konadam, ammadam, transfer cheyadam kudaradu.",
   "hi": "पॉइंट्स मुफ़्त डेमो पॉइंट्स हैं और सिर्फ़ आपके एडमिन ही इन्हें जोड़ सकते हैं। यहाँ पूछिए (या Hi लिखकर Refills चुनिए), आपके एडमिन जोड़ देंगे। पॉइंट्स की कोई नकद कीमत नहीं है; इन्हें खरीदा, बेचा या ट्रांसफ़र नहीं किया जा सकता।",
   "hi-latn": "Points free demo points hain aur sirf aapke Admin hi inhe jod sakte hain. Yahan poochiye (ya Hi likhkar Refills chuniye), aapke Admin jod denge. Points ki koi cash value nahi hai; inhe khareeda, becha ya transfer nahi kiya ja sakta.",
   "ta": "பாயிண்ட்கள் இலவச டெமோ பாயிண்ட்கள்; உங்கள் அட்மின் மட்டுமே சேர்க்க முடியும். இங்கே கேளுங்கள் (அல்லது Hi எழுதி Refills தேர்வு செய்யுங்கள்), அட்மின் சேர்ப்பார். பாயிண்ட்களுக்கு பண மதிப்பு இல்லை; வாங்கவோ விற்கவோ மாற்றவோ முடியாது.",
   "kn": "ಪಾಯಿಂಟ್‌ಗಳು ಉಚಿತ ಡೆಮೊ ಪಾಯಿಂಟ್‌ಗಳು, ನಿಮ್ಮ ಅಡ್ಮಿನ್ ಮಾತ್ರ ಸೇರಿಸಬಹುದು. ಇಲ್ಲಿ ಕೇಳಿ (ಅಥವಾ Hi ಬರೆದು Refills ಆರಿಸಿ), ಅಡ್ಮಿನ್ ಸೇರಿಸುತ್ತಾರೆ. ಪಾಯಿಂಟ್‌ಗಳಿಗೆ ಹಣದ ಮೌಲ್ಯವಿಲ್ಲ; ಖರೀದಿ, ಮಾರಾಟ, ವರ್ಗಾವಣೆ ಸಾಧ್ಯವಿಲ್ಲ.",
   "ml": "പോയിന്റുകൾ സൗജന്യ ഡെമോ പോയിന്റുകളാണ്; നിങ്ങളുടെ അഡ്മിനു മാത്രമേ ചേർക്കാൻ കഴിയൂ. ഇവിടെ ചോദിക്കൂ (അല്ലെങ്കിൽ Hi എഴുതി Refills തിരഞ്ഞെടുക്കൂ), അഡ്മിൻ ചേർക്കും. പോയിന്റുകൾക്ക് പണമൂല്യമില്ല; വാങ്ങാനോ വിൽക്കാനോ കൈമാറാനോ കഴിയില്ല.",
   "bn": "পয়েন্ট বিনামূল্যের ডেমো পয়েন্ট, শুধু আপনার অ্যাডমিনই যোগ করতে পারেন। এখানে জিজ্ঞেস করুন (বা Hi লিখে Refills বেছে নিন), অ্যাডমিন যোগ করে দেবেন। পয়েন্টের কোনো নগদ মূল্য নেই; কেনা, বেচা বা হস্তান্তর করা যায় না।",
   "mr": "पॉइंट्स हे मोफत डेमो पॉइंट्स आहेत आणि फक्त तुमचे ॲडमिनच ते जोडू शकतात. इथे विचारा (किंवा Hi लिहून Refills निवडा), ॲडमिन जोडतील. पॉइंट्सना रोख किंमत नाही; ते विकत घेता, विकता किंवा ट्रान्सफर करता येत नाहीत.",
   "gu": "પોઇન્ટ્સ મફત ડેમો પોઇન્ટ્સ છે અને ફક્ત તમારા એડમિન જ ઉમેરી શકે છે. અહીં પૂછો (અથવા Hi લખીને Refills પસંદ કરો), એડમિન ઉમેરશે. પોઇન્ટ્સની કોઈ રોકડ કિંમત નથી; ખરીદી, વેચાણ કે ટ્રાન્સફર થઈ શકતું નથી."
  }
 },
 {
  "id": "password",
  "k": [
   "password",
   "passwd",
   "forgot",
   "reset",
   "marchipoya",
   "bhool",
   "పాస్వర్డ్",
   "పాస్‌వర్డ్",
   "పాస్ వర్డ్",
   "पासवर्ड",
   "கடவுச்சொல்",
   "பாஸ்வேர்ட்",
   "ಪಾಸ್‌ವರ್ಡ್",
   "ಪಾಸ್ವರ್ಡ್",
   "പാസ്‌വേഡ്",
   "പാസ്വേഡ്",
   "পাসওয়ার্ড",
   "પાસવર્ડ"
  ],
  "q": {
   "en": "Forgot my password",
   "te": "పాస్‌వర్డ్ మర్చిపోయాను",
   "te-latn": "Password marchipoyanu",
   "hi": "पासवर्ड भूल गया",
   "hi-latn": "Password bhool gaya",
   "ta": "கடவுச்சொல் மறந்துவிட்டேன்",
   "kn": "ಪಾಸ್‌ವರ್ಡ್ ಮರೆತಿದ್ದೇನೆ",
   "ml": "പാസ്‌വേഡ് മറന്നു",
   "bn": "পাসওয়ার্ড ভুলে গেছি",
   "mr": "पासवर्ड विसरलो",
   "gu": "પાસવર્ડ ભૂલી ગયો"
  },
  "a": {
   "en": "Your Admin can reset your password and send you a new temporary password. Write “please reset my password” here, then change it in Profile → Change Password after signing in.",
   "te": "మీ అడ్మిన్ మీ పాస్‌వర్డ్ రీసెట్ చేసి కొత్త తాత్కాలిక పాస్‌వర్డ్ పంపగలరు. ఇక్కడ “పాస్‌వర్డ్ రీసెట్ చేయండి” అని రాయండి. లాగిన్ అయ్యాక Profile → Change Passwordలో మార్చుకోండి.",
   "te-latn": "Mee Admin mee password reset chesi kotha temporary password pampagalaru. Ikkada “password reset cheyandi” ani rayandi. Login ayyaka Profile → Change Password lo marchukondi.",
   "hi": "आपके एडमिन पासवर्ड रीसेट करके नया अस्थायी पासवर्ड भेज सकते हैं। यहाँ “मेरा पासवर्ड रीसेट करें” लिखिए। लॉगिन के बाद Profile → Change Password में बदल लीजिए।",
   "hi-latn": "Aapke Admin password reset karke naya temporary password bhej sakte hain. Yahan “mera password reset karein” likhiye. Login ke baad Profile → Change Password mein badal lijiye.",
   "ta": "உங்கள் அட்மின் கடவுச்சொல்லை மீட்டமைத்து புதிய தற்காலிக கடவுச்சொல் அனுப்ப முடியும். இங்கே “என் கடவுச்சொல்லை மீட்டமைக்கவும்” என எழுதுங்கள். உள்நுழைந்த பின் Profile → Change Password-ல் மாற்றுங்கள்.",
   "kn": "ನಿಮ್ಮ ಅಡ್ಮಿನ್ ಪಾಸ್‌ವರ್ಡ್ ಮರುಹೊಂದಿಸಿ ಹೊಸ ತಾತ್ಕಾಲಿಕ ಪಾಸ್‌ವರ್ಡ್ ಕಳುಹಿಸಬಹುದು. ಇಲ್ಲಿ “ನನ್ನ ಪಾಸ್‌ವರ್ಡ್ ರೀಸೆಟ್ ಮಾಡಿ” ಎಂದು ಬರೆಯಿರಿ. ಲಾಗಿನ್ ಆದ ಮೇಲೆ Profile → Change Password ನಲ್ಲಿ ಬದಲಿಸಿ.",
   "ml": "നിങ്ങളുടെ അഡ്മിന് പാസ്‌വേഡ് റീസെറ്റ് ചെയ്ത് പുതിയ താൽക്കാലിക പാസ്‌വേഡ് അയയ്ക്കാം. ഇവിടെ “എന്റെ പാസ്‌വേഡ് റീസെറ്റ് ചെയ്യൂ” എന്ന് എഴുതുക. ലോഗിൻ ചെയ്ത ശേഷം Profile → Change Password-ൽ മാറ്റുക.",
   "bn": "আপনার অ্যাডমিন পাসওয়ার্ড রিসেট করে নতুন অস্থায়ী পাসওয়ার্ড পাঠাতে পারেন। এখানে লিখুন “আমার পাসওয়ার্ড রিসেট করুন”। লগইনের পর Profile → Change Password-এ বদলে নিন।",
   "mr": "तुमचे ॲडमिन पासवर्ड रीसेट करून नवीन तात्पुरता पासवर्ड पाठवू शकतात. इथे “माझा पासवर्ड रीसेट करा” असे लिहा. लॉगिननंतर Profile → Change Password मध्ये बदला.",
   "gu": "તમારા એડમિન પાસવર્ડ રીસેટ કરીને નવો કામચલાઉ પાસવર્ડ મોકલી શકે છે. અહીં “મારો પાસવર્ડ રીસેટ કરો” લખો. લોગિન પછી Profile → Change Passwordમાં બદલો."
  }
 },
 {
  "id": "suspended",
  "k": [
   "suspend",
   "suspended",
   "closed",
   "locked",
   "not opening",
   "rate",
   "odds",
   "సస్పెండ్",
   "ఆగిపోయింది",
   "सस्पेंड",
   "मार्केट बंद",
   "சஸ்பெண்ட்",
   "நிறுத்த",
   "ನಿಂತಿದೆ",
   "ಸಸ್ಪೆಂಡ್",
   "സസ്പെൻഡ്",
   "നിർത്തി",
   "সাসপেন্ড",
   "মার্কেট বন্ধ",
   "थांबले",
   "માર્કેટ બંધ"
  ],
  "q": {
   "en": "Why is the market suspended?",
   "te": "మార్కెట్ ఎందుకు సస్పెండ్?",
   "te-latn": "Market enduku suspend?",
   "hi": "मार्केट सस्पेंड क्यों है?",
   "hi-latn": "Market suspend kyun hai?",
   "ta": "மார்க்கெட் ஏன் நிறுத்தம்?",
   "kn": "ಮಾರ್ಕೆಟ್ ಏಕೆ ನಿಂತಿದೆ?",
   "ml": "മാർക്കറ്റ് എന്തുകൊണ്ട് നിർത്തി?",
   "bn": "মার্কেট কেন বন্ধ?",
   "mr": "मार्केट का थांबले?",
   "gu": "માર્કેટ કેમ બંધ છે?"
  },
  "a": {
   "en": "Markets pause by themselves for a few seconds after a wicket, four, six, review, rain or new innings, and when the live score stops updating. If a score fault affected a bet, those points come back automatically with a notice.",
   "te": "వికెట్, ఫోర్, సిక్స్, రివ్యూ, వర్షం లేదా కొత్త ఇన్నింగ్స్ తర్వాత, లైవ్ స్కోర్ ఆగిపోయినప్పుడు మార్కెట్ కొన్ని సెకన్లు ఆటోమేటిక్‌గా ఆగుతుంది. స్కోర్ లోపం వల్ల బెట్ ప్రభావితమైతే ఆ పాయింట్లు నోటీసుతో తిరిగి వస్తాయి.",
   "te-latn": "Wicket, four, six, review, varsham leda kotha innings tarvatha, live score aagipoyinappudu market konni seconds automatic ga aaguthundi. Score error valla bet affect aithe aa points notice tho tirigi vasthayi.",
   "hi": "विकेट, चौका, छक्का, रिव्यू, बारिश या नई पारी के बाद और लाइव स्कोर रुकने पर मार्केट कुछ सेकंड अपने-आप रुकता है। स्कोर की गड़बड़ी से बेट प्रभावित हुई तो वे पॉइंट्स सूचना के साथ वापस आ जाते हैं।",
   "hi-latn": "Wicket, four, six, review, baarish ya nayi innings ke baad aur live score rukne par market kuch second apne-aap rukta hai. Score ki gadbad se bet par asar hua to woh points notice ke saath wapas aa jaate hain.",
   "ta": "விக்கெட், ஃபோர், சிக்ஸ், ரிவ்யூ, மழை அல்லது புதிய இன்னிங்ஸுக்குப் பிறகு, நேரலை ஸ்கோர் நின்றால் சந்தை சில வினாடிகள் தானாக நிற்கும். ஸ்கோர் பிழையால் பெட் பாதிக்கப்பட்டால் அந்த பாயிண்ட்கள் அறிவிப்புடன் திரும்ப வரும்.",
   "kn": "ವಿಕೆಟ್, ಫೋರ್, ಸಿಕ್ಸ್, ರಿವ್ಯೂ, ಮಳೆ ಅಥವಾ ಹೊಸ ಇನ್ನಿಂಗ್ಸ್ ನಂತರ, ಲೈವ್ ಸ್ಕೋರ್ ನಿಂತಾಗ ಮಾರ್ಕೆಟ್ ಕೆಲವು ಸೆಕೆಂಡು ತಾನಾಗಿ ನಿಲ್ಲುತ್ತದೆ. ಸ್ಕೋರ್ ದೋಷದಿಂದ ಬೆಟ್‌ಗೆ ತೊಂದರೆಯಾದರೆ ಆ ಪಾಯಿಂಟ್‌ಗಳು ಸೂಚನೆಯೊಂದಿಗೆ ಹಿಂತಿರುಗುತ್ತವೆ.",
   "ml": "വിക്കറ്റ്, ഫോർ, സിക്സ്, റിവ്യൂ, മഴ, പുതിയ ഇന്നിംഗ്സ് എന്നിവയ്ക്കു ശേഷവും ലൈവ് സ്കോർ നിന്നാലും മാർക്കറ്റ് കുറച്ച് സെക്കൻഡ് സ്വയം നിർത്തും. സ്കോർ പിശക് ബെറ്റിനെ ബാധിച്ചാൽ ആ പോയിന്റുകൾ അറിയിപ്പോടെ തിരികെ വരും.",
   "bn": "উইকেট, চার, ছক্কা, রিভিউ, বৃষ্টি বা নতুন ইনিংসের পরে এবং লাইভ স্কোর থেমে গেলে মার্কেট কয়েক সেকেন্ড নিজে থেকে বন্ধ থাকে। স্কোরের ত্রুটিতে বেট প্রভাবিত হলে সেই পয়েন্ট নোটিশসহ ফেরত আসে।",
   "mr": "विकेट, चौकार, षटकार, रिव्ह्यू, पाऊस किंवा नवीन डावानंतर आणि लाइव्ह स्कोर थांबल्यावर मार्केट काही सेकंद आपोआप थांबते. स्कोरच्या चुकीमुळे बेटवर परिणाम झाला तर ते पॉइंट्स सूचनेसह परत येतात.",
   "gu": "વિકેટ, ચોગ્ગો, છગ્ગો, રિવ્યૂ, વરસાદ કે નવી ઇનિંગ્સ પછી અને લાઇવ સ્કોર અટકે ત્યારે માર્કેટ થોડી સેકન્ડ આપમેળે અટકે છે. સ્કોરની ભૂલથી બેટને અસર થાય તો તે પોઇન્ટ્સ સૂચના સાથે પાછા આવે છે."
  }
 },
 {
  "id": "rules",
  "k": [
   "rule",
   "rules",
   "how to play",
   "settle",
   "result",
   "niyam",
   "రూల్స్",
   "నియమాలు",
   "नियम",
   "விதி",
   "ನಿಯಮ",
   "നിയമ",
   "নিয়ম",
   "નિયમ"
  ],
  "q": {
   "en": "Rules of the game",
   "te": "ఆట రూల్స్",
   "te-latn": "Aata rules",
   "hi": "खेल के नियम",
   "hi-latn": "Khel ke niyam",
   "ta": "விளையாட்டு விதிகள்",
   "kn": "ಆಟದ ನಿಯಮಗಳು",
   "ml": "കളിയുടെ നിയമങ്ങൾ",
   "bn": "খেলার নিয়ম",
   "mr": "खेळाचे नियम",
   "gu": "રમતના નિયમો"
  },
  "a": {
   "en": "Rates move with the real live score. Match bets settle on the official result; sessions settle when that over is done. A tie, no result or abandoned match returns match bets. Full rules are in the Rules tab.",
   "te": "రేట్లు అసలు లైవ్ స్కోర్‌తో మారుతాయి. మ్యాచ్ బెట్లు అధికారిక ఫలితంతో, సెషన్లు ఆ ఓవర్ పూర్తయ్యాక సెటిల్ అవుతాయి. టై, ఫలితం లేకపోవడం లేదా రద్దయిన మ్యాచ్‌లో మ్యాచ్ బెట్లు తిరిగి వస్తాయి. పూర్తి రూల్స్ Rules ట్యాబ్‌లో ఉన్నాయి.",
   "te-latn": "Rates asalu live score tho maruthayi. Match bets official result tho, sessions aa over purthayyaka settle avuthayi. Tie, no result leda raddu aina match lo match bets tirigi vasthayi. Full rules Rules tab lo unnayi.",
   "hi": "रेट असली लाइव स्कोर के साथ बदलते हैं। मैच बेट आधिकारिक नतीजे पर और सेशन वह ओवर पूरा होने पर सेटल होते हैं। टाई, नो रिज़ल्ट या रद्द मैच में मैच बेट वापस होती हैं। पूरे नियम Rules टैब में हैं।",
   "hi-latn": "Rate asli live score ke saath badalte hain. Match bet official result par aur session woh over poora hone par settle hote hain. Tie, no result ya radd match mein match bet wapas hoti hain. Poore niyam Rules tab mein hain.",
   "ta": "ரேட்கள் உண்மையான நேரலை ஸ்கோருடன் மாறும். மேட்ச் பெட்கள் அதிகாரப்பூர்வ முடிவில், செஷன்கள் அந்த ஓவர் முடிந்ததும் தீர்க்கப்படும். டை, முடிவில்லை அல்லது ரத்தான போட்டியில் மேட்ச் பெட்கள் திரும்பும். முழு விதிகள் Rules தாவலில்.",
   "kn": "ರೇಟ್‌ಗಳು ನಿಜವಾದ ಲೈವ್ ಸ್ಕೋರ್ ಜೊತೆ ಬದಲಾಗುತ್ತವೆ. ಮ್ಯಾಚ್ ಬೆಟ್‌ಗಳು ಅಧಿಕೃತ ಫಲಿತಾಂಶದಲ್ಲಿ, ಸೆಷನ್‌ಗಳು ಆ ಓವರ್ ಮುಗಿದಾಗ ಸೆಟಲ್ ಆಗುತ್ತವೆ. ಟೈ, ಫಲಿತಾಂಶವಿಲ್ಲ ಅಥವಾ ರದ್ದಾದ ಪಂದ್ಯದಲ್ಲಿ ಮ್ಯಾಚ್ ಬೆಟ್ ಹಿಂತಿರುಗುತ್ತದೆ. ಪೂರ್ಣ ನಿಯಮಗಳು Rules ಟ್ಯಾಬ್‌ನಲ್ಲಿವೆ.",
   "ml": "റേറ്റുകൾ യഥാർത്ഥ ലൈവ് സ്കോറിനൊപ്പം മാറും. മാച്ച് ബെറ്റുകൾ ഔദ്യോഗിക ഫലത്തിലും സെഷനുകൾ ആ ഓവർ കഴിയുമ്പോഴും സെറ്റിൽ ആകും. ടൈ, ഫലമില്ലായ്മ, റദ്ദായ മത്സരം എന്നിവയിൽ മാച്ച് ബെറ്റുകൾ തിരികെ ലഭിക്കും. മുഴുവൻ നിയമങ്ങൾ Rules ടാബിൽ.",
   "bn": "রেট আসল লাইভ স্কোরের সঙ্গে বদলায়। ম্যাচ বেট অফিসিয়াল ফলাফলে আর সেশন সেই ওভার শেষ হলে সেটল হয়। টাই, ফলাফল নেই বা বাতিল ম্যাচে ম্যাচ বেট ফেরত আসে। সম্পূর্ণ নিয়ম Rules ট্যাবে।",
   "mr": "रेट खऱ्या लाइव्ह स्कोरसोबत बदलतात. मॅच बेट अधिकृत निकालावर आणि सेशन ते षटक पूर्ण झाल्यावर सेटल होतात. टाय, निकाल नाही किंवा रद्द सामन्यात मॅच बेट परत होतात. पूर्ण नियम Rules टॅबमध्ये आहेत.",
   "gu": "રેટ ખરા લાઇવ સ્કોર સાથે બદલાય છે. મેચ બેટ સત્તાવાર પરિણામ પર અને સેશન તે ઓવર પૂરી થાય ત્યારે સેટલ થાય છે. ટાઈ, નો રિઝલ્ટ કે રદ મેચમાં મેચ બેટ પાછા મળે છે. પૂરા નિયમો Rules ટેબમાં છે."
  }
 },
 {
  "id": "admin",
  "k": [
   "admin",
   "contact",
   "call",
   "helpline",
   "support",
   "అడ్మిన్",
   "सम्पर्क",
   "एडमिन",
   "அட்மின்",
   "ಅಡ್ಮಿನ್",
   "അഡ്മിൻ",
   "অ্যাডমিন",
   "ॲडमिन",
   "એડમિન"
  ],
  "q": {
   "en": "How do I contact my Admin?",
   "te": "అడ్మిన్‌ని ఎలా సంప్రదించాలి?",
   "te-latn": "Admin ni ela contact cheyali?",
   "hi": "एडमिन से कैसे बात करें?",
   "hi-latn": "Admin se kaise baat karein?",
   "ta": "அட்மினை எப்படி தொடர்பு கொள்வது?",
   "kn": "ಅಡ್ಮಿನ್ ಸಂಪರ್ಕ ಹೇಗೆ?",
   "ml": "അഡ്മിനെ എങ്ങനെ ബന്ധപ്പെടാം?",
   "bn": "অ্যাডমিনের সঙ্গে কীভাবে যোগাযোগ করব?",
   "mr": "ॲडमिनशी संपर्क कसा करायचा?",
   "gu": "એડમિનનો સંપર્ક કેવી રીતે કરવો?"
  },
  "a": {
   "en": "Write here in Chat and your Admin replies here. For WhatsApp, tap the green Helpline button: WhatsApp opens with your Admin and your message goes only when you press Send.",
   "te": "ఇక్కడ చాట్‌లో రాయండి, మీ అడ్మిన్ ఇక్కడే జవాబిస్తారు. WhatsApp కోసం పచ్చని Helpline బటన్ నొక్కండి: మీ అడ్మిన్‌తో WhatsApp తెరుచుకుంటుంది, మీరు Send నొక్కితేనే మెసేజ్ వెళ్తుంది.",
   "te-latn": "Ikkada Chat lo rayandi, mee Admin ikkade reply istharu. WhatsApp kosam green Helpline button nokkandi: mee Admin tho WhatsApp open avuthundi, meeru Send nokkithene message velthundi.",
   "hi": "यहीं चैट में लिखिए, आपके एडमिन यहीं जवाब देंगे। WhatsApp के लिए हरा Helpline बटन दबाइए: एडमिन के साथ WhatsApp खुलेगा और Send दबाने पर ही संदेश जाएगा।",
   "hi-latn": "Yahin Chat mein likhiye, aapke Admin yahin jawab denge. WhatsApp ke liye hara Helpline button dabaiye: Admin ke saath WhatsApp khulega aur Send dabane par hi message jayega.",
   "ta": "இங்கே சாட்டில் எழுதுங்கள், உங்கள் அட்மின் இங்கேயே பதில் அளிப்பார். WhatsApp-க்கு பச்சை Helpline பொத்தானை அழுத்துங்கள்: அட்மினுடன் WhatsApp திறக்கும், Send அழுத்தினால் மட்டுமே செய்தி செல்லும்.",
   "kn": "ಇಲ್ಲಿ ಚಾಟ್‌ನಲ್ಲಿ ಬರೆಯಿರಿ, ನಿಮ್ಮ ಅಡ್ಮಿನ್ ಇಲ್ಲೇ ಉತ್ತರಿಸುತ್ತಾರೆ. WhatsApp‌ಗಾಗಿ ಹಸಿರು Helpline ಬಟನ್ ಒತ್ತಿ: ಅಡ್ಮಿನ್ ಜೊತೆ WhatsApp ತೆರೆಯುತ್ತದೆ, Send ಒತ್ತಿದಾಗ ಮಾತ್ರ ಸಂದೇಶ ಹೋಗುತ್ತದೆ.",
   "ml": "ഇവിടെ ചാറ്റിൽ എഴുതൂ, നിങ്ങളുടെ അഡ്മിൻ ഇവിടെ മറുപടി നൽകും. WhatsApp-നായി പച്ച Helpline ബട്ടൺ അമർത്തൂ: അഡ്മിനുമായി WhatsApp തുറക്കും, Send അമർത്തിയാൽ മാത്രമേ സന്ദേശം പോകൂ.",
   "bn": "এখানে চ্যাটে লিখুন, আপনার অ্যাডমিন এখানেই উত্তর দেবেন। WhatsApp-এর জন্য সবুজ Helpline বোতাম চাপুন: অ্যাডমিনের সঙ্গে WhatsApp খুলবে, Send চাপলেই বার্তা যাবে।",
   "mr": "इथे चॅटमध्ये लिहा, तुमचे ॲडमिन इथेच उत्तर देतील. WhatsApp साठी हिरवे Helpline बटण दाबा: ॲडमिनसोबत WhatsApp उघडेल आणि Send दाबल्यावरच संदेश जाईल.",
   "gu": "અહીં ચેટમાં લખો, તમારા એડમિન અહીં જ જવાબ આપશે. WhatsApp માટે લીલું Helpline બટન દબાવો: એડમિન સાથે WhatsApp ખુલશે અને Send દબાવો ત્યારે જ સંદેશ જશે."
  }
 },
 {
  "id": "whatsapp",
  "k": [
   "whatsapp",
   "code",
   "verify",
   "verification",
   "otp",
   "approve",
   "వాట్సాప్",
   "కోడ్",
   "व्हाट्सएप",
   "कोड",
   "வாட்ஸ்அப்",
   "குறியீடு",
   "ವಾಟ್ಸಾಪ್",
   "ಕೋಡ್",
   "വാട്ട്സ്ആപ്പ്",
   "കോഡ്",
   "হোয়াটসঅ্যাপ",
   "কোড",
   "કોડ"
  ],
  "q": {
   "en": "WhatsApp code / verification",
   "te": "WhatsApp కోడ్ ఎందుకు?",
   "te-latn": "WhatsApp code enduku?",
   "hi": "WhatsApp कोड क्यों?",
   "hi-latn": "WhatsApp code kyun?",
   "ta": "WhatsApp குறியீடு ஏன்?",
   "kn": "WhatsApp ಕೋಡ್ ಏಕೆ?",
   "ml": "WhatsApp കോഡ് എന്തിന്?",
   "bn": "WhatsApp কোড কেন?",
   "mr": "WhatsApp कोड का?",
   "gu": "WhatsApp કોડ કેમ?"
  },
  "a": {
   "en": "The WhatsApp code is asked once per phone. Tap “Send code on WhatsApp”, press Send, and wait for your Admin to approve. You are not asked again on that phone until you log out or your WhatsApp number changes.",
   "te": "WhatsApp కోడ్ ఒక్కో ఫోన్‌కి ఒక్కసారే అడుగుతుంది. “Send code on WhatsApp” నొక్కి, Send నొక్కి, మీ అడ్మిన్ ఆమోదం కోసం వేచి ఉండండి. Logout చేసే వరకు లేదా మీ WhatsApp నంబర్ మారే వరకు ఆ ఫోన్‌లో మళ్లీ అడగదు.",
   "te-latn": "WhatsApp code okko phone ki okkasare aduguthundi. “Send code on WhatsApp” nokki, Send nokki, mee Admin approve kosam wait cheyandi. Logout chese varaku leda mee WhatsApp number mare varaku aa phone lo malli adagadu.",
   "hi": "WhatsApp कोड हर फ़ोन पर एक बार ही माँगा जाता है। “Send code on WhatsApp” दबाइए, Send दबाइए और एडमिन की मंज़ूरी का इंतज़ार कीजिए। Logout करने या WhatsApp नंबर बदलने तक उस फ़ोन पर दोबारा नहीं पूछा जाएगा।",
   "hi-latn": "WhatsApp code har phone par ek baar hi maanga jaata hai. “Send code on WhatsApp” dabaiye, Send dabaiye aur Admin ke approval ka intezaar kijiye. Logout karne ya WhatsApp number badalne tak us phone par dobara nahi poocha jayega.",
   "ta": "WhatsApp குறியீடு ஒவ்வொரு போனுக்கும் ஒருமுறை மட்டுமே கேட்கப்படும். “Send code on WhatsApp” அழுத்தி, Send அழுத்தி, அட்மின் ஒப்புதலுக்குக் காத்திருங்கள். Logout செய்யும் வரை அல்லது WhatsApp எண் மாறும் வரை அந்த போனில் மீண்டும் கேட்காது.",
   "kn": "WhatsApp ಕೋಡ್ ಪ್ರತಿ ಫೋನ್‌ಗೆ ಒಮ್ಮೆ ಮಾತ್ರ ಕೇಳಲಾಗುತ್ತದೆ. “Send code on WhatsApp” ಒತ್ತಿ, Send ಒತ್ತಿ, ಅಡ್ಮಿನ್ ಅನುಮೋದನೆಗೆ ಕಾಯಿರಿ. Logout ಮಾಡುವವರೆಗೆ ಅಥವಾ WhatsApp ಸಂಖ್ಯೆ ಬದಲಾಗುವವರೆಗೆ ಆ ಫೋನ್‌ನಲ್ಲಿ ಮತ್ತೆ ಕೇಳುವುದಿಲ್ಲ.",
   "ml": "WhatsApp കോഡ് ഓരോ ഫോണിലും ഒരിക്കൽ മാത്രമേ ചോദിക്കൂ. “Send code on WhatsApp” അമർത്തി Send അമർത്തി അഡ്മിന്റെ അംഗീകാരത്തിനായി കാത്തിരിക്കൂ. Logout ചെയ്യുന്നതുവരെയോ WhatsApp നമ്പർ മാറുന്നതുവരെയോ ആ ഫോണിൽ വീണ്ടും ചോദിക്കില്ല.",
   "bn": "WhatsApp কোড প্রতি ফোনে একবারই চাওয়া হয়। “Send code on WhatsApp” চাপুন, Send চাপুন এবং অ্যাডমিনের অনুমোদনের অপেক্ষা করুন। Logout না করা বা WhatsApp নম্বর না বদলানো পর্যন্ত সেই ফোনে আর চাওয়া হবে না।",
   "mr": "WhatsApp कोड प्रत्येक फोनवर एकदाच विचारला जातो. “Send code on WhatsApp” दाबा, Send दाबा आणि ॲडमिनच्या मंजुरीची वाट पाहा. Logout करेपर्यंत किंवा WhatsApp नंबर बदलेपर्यंत त्या फोनवर पुन्हा विचारले जाणार नाही.",
   "gu": "WhatsApp કોડ દરેક ફોન પર એક જ વાર માંગવામાં આવે છે. “Send code on WhatsApp” દબાવો, Send દબાવો અને એડમિનની મંજૂરીની રાહ જુઓ. Logout ન કરો કે WhatsApp નંબર ન બદલાય ત્યાં સુધી તે ફોન પર ફરી પૂછાશે નહીં."
  }
 }
];
export const HANDOVER = {
 "en": "I could not find an automatic answer. Your message is with {admin}, who will reply here. For urgent help tap Helpline.",
 "te": "దీనికి ఆటోమేటిక్ జవాబు దొరకలేదు. మీ మెసేజ్ {admin} గారికి చేరింది, వారు ఇక్కడే జవాబిస్తారు. అత్యవసరమైతే Helpline నొక్కండి.",
 "te-latn": "Deeniki automatic javabu dorakaledu. Mee message {admin} gariki cherindi, varu ikkade reply istharu. Urgent aithe Helpline nokkandi.",
 "hi": "इसका स्वचालित जवाब नहीं मिला। आपका संदेश {admin} तक पहुँच गया है, वे यहीं जवाब देंगे। ज़रूरी हो तो Helpline दबाइए।",
 "hi-latn": "Iska automatic jawab nahi mila. Aapka message {admin} tak pahunch gaya hai, woh yahin jawab denge. Zaroori ho to Helpline dabaiye.",
 "ta": "இதற்கு தானியங்கி பதில் கிடைக்கவில்லை. உங்கள் செய்தி {admin}-க்குச் சென்றது, அவர் இங்கே பதில் அளிப்பார். அவசரமெனில் Helpline அழுத்துங்கள்.",
 "kn": "ಇದಕ್ಕೆ ಸ್ವಯಂ ಉತ್ತರ ಸಿಗಲಿಲ್ಲ. ನಿಮ್ಮ ಸಂದೇಶ {admin} ಅವರಿಗೆ ತಲುಪಿದೆ, ಅವರು ಇಲ್ಲೇ ಉತ್ತರಿಸುತ್ತಾರೆ. ತುರ್ತು ಇದ್ದರೆ Helpline ಒತ್ತಿ.",
 "ml": "ഇതിന് ഓട്ടോമാറ്റിക് മറുപടി കിട്ടിയില്ല. നിങ്ങളുടെ സന്ദേശം {admin}-ന് എത്തി, അവർ ഇവിടെ മറുപടി നൽകും. അടിയന്തരമെങ്കിൽ Helpline അമർത്തൂ.",
 "bn": "এর স্বয়ংক্রিয় উত্তর পাওয়া যায়নি। আপনার বার্তা {admin}-এর কাছে পৌঁছেছে, তিনি এখানেই উত্তর দেবেন। জরুরি হলে Helpline চাপুন।",
 "mr": "याचे स्वयंचलित उत्तर सापडले नाही. तुमचा संदेश {admin} यांच्यापर्यंत पोहोचला आहे, ते इथेच उत्तर देतील. तातडीचे असेल तर Helpline दाबा.",
 "gu": "આનો આપમેળે જવાબ મળ્યો નથી. તમારો સંદેશ {admin} સુધી પહોંચ્યો છે, તેઓ અહીં જ જવાબ આપશે. તાત્કાલિક હોય તો Helpline દબાવો."
};

/* ---------- language of a message ---------- */
const SCRIPTS = [['te', 0x0c00, 0x0c7f], ['hi', 0x0900, 0x097f], ['ta', 0x0b80, 0x0bff], ['kn', 0x0c80, 0x0cff], ['ml', 0x0d00, 0x0d7f], ['bn', 0x0980, 0x09ff], ['gu', 0x0a80, 0x0aff]];
const MARATHI = /(आहे|आहेत|माझ|मला|तुम्ही|काय|कसे|करायच|मिळ|झाल|नाही|आणि|पाहिजे|थांब|हवे)/;
const words = s => (s.toLowerCase().match(/[a-z]+/g) || []);
const TE = new Set('nenu naku naaku meeru miru mee ela yela enti emi emiti ledhu ledu kavali kaavali cheyyali cheyali cheyandi chey avvatledu avvadam avthundi avuthundi avtundi unnayi undi undhi cheppandi cheppu ekkada endhuku enduku chesthe chesanu ivvandi ivvu garu gaaru andi babu raledu vachindi vasthundi vastundi entha inka ippudu chala baaga kada kani tho nundi ayyindi poyindi marchipoyanu marchipoya telusu teliyadu nuvvu neeku eppudu evaru pettandi kosam leda chusanu chudandi kavalandi enni'.split(' '));
const HI = new Set('mera meri mere mujhe muje aap aapka aapki kaise kaisa kya kyu kyun nahi nahin hai hain karo karein kijiye kab chahiye bhai bhaiya milega raha rahi gaya gayi kar dena dijiye batao bataiye paise abhi kitna kitne kaun yeh woh hua hoga sakta sakte pata bhool hum humko tum tumhara accha theek kuch'.split(' '));
const TA = new Set('enna epdi eppadi enaku enakku illa illai venum vendum panna pannunga sollunga romba inga anga yaaru ungal naan nandri seri aagala mudiyala kudunga irukku iruku vanakkam'.split(' '));
/** Language of a message: Indian scripts by their letters, Telugu/Hindi/Tamil typed in English letters by common words, else English. */
export function detectLang(text) {
  const s = String(text || '');
  const count = {};
  for (const ch of s) { const c = ch.codePointAt(0); for (const [l, a, b] of SCRIPTS) if (c >= a && c <= b) count[l] = (count[l] || 0) + 1; }
  const top = Object.entries(count).sort((a, b) => b[1] - a[1])[0];
  if (top && top[1] >= 2) return top[0] === 'hi' && MARATHI.test(s) ? 'mr' : top[0];
  const w = words(s), score = { 'te-latn': 0, 'hi-latn': 0, ta: 0 };
  for (const x of w) { if (TE.has(x)) score['te-latn']++; if (HI.has(x)) score['hi-latn']++; if (TA.has(x)) score.ta++; }
  const best = Object.entries(score).sort((a, b) => b[1] - a[1])[0];
  return best[1] >= 1 ? best[0] : 'en';
}

/* ---------- settings ---------- */
const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const cleanLong = (s, n) => String(s ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim().slice(0, n);
/** Validates an edited list from the Admin panel: [{id, q:{lang:text}, a:{lang:text}, k:[words]}]. */
export function cleanFaq(list) {
  if (!Array.isArray(list)) return null;
  const out = [];
  for (const x of list.slice(0, MAX_FAQ)) {
    const q = {}, a = {};
    for (const l of Object.keys(LANGS)) { const qq = clean(x?.q?.[l], 80), aa = cleanLong(x?.a?.[l], 600); if (qq) q[l] = qq; if (aa) a[l] = aa; }
    const k = (Array.isArray(x?.k) ? x.k : String(x?.k ?? '').split(',')).map(w => clean(w, 30).toLowerCase()).filter(Boolean).slice(0, 30);
    if (q.en || Object.keys(q).length) if (Object.keys(a).length) out.push({ id: clean(x?.id, 20).replace(/[^a-z0-9_-]/gi, '') || 'q' + (out.length + 1), q, a, k });
  }
  return out;
}
/** Bot settings that answer a Player: their own Admin's, else the Super Admin's, else the defaults. */
export function botFor(db, ownerIds) {
  for (const id of ownerIds) if (id && db.bot && Object.hasOwn(db.bot, id)) return db.bot[id];
  return { enabled: true, faq: DEFAULT_FAQ };
}
const norm = s => ' ' + String(s).toLowerCase().replace(/[\u200c\u200d]/g, '').replace(/[^a-z0-9\u0900-\u0dff ]+/g, ' ').replace(/\s+/g, ' ') + ' ';
/** Best FAQ answer for a message, or null. A tapped quick question (in any language) matches exactly. */
export function answerFor(faq, text) {
  const t = norm(text);
  for (const f of faq) for (const q of Object.values(f.q || {})) if (norm(q) === t) return f;
  let best = null, score = 0;
  for (const f of faq) {
    let s = 0;
    for (const k of f.k || []) {
      const w = norm(k).trim(); if (!w) continue;
      if (t.includes(' ' + w + ' ') || (/[\u0900-\u0dff]/.test(w) && t.includes(w)) || (w.length >= 5 && t.includes(' ' + w))) s += w.split(' ').length;
    }
    if (s > score) { score = s; best = f; }
  }
  return best;
}
export const quickQuestions = (settings, lang) => settings?.enabled ? (settings.faq || []).map(f => pick(f.q, lang)).filter(Boolean).slice(0, 8) : [];

/* ---------- menu: 1 New account, 2 Refills, 3 Withdraws, 4 Other issues, 5 Help ---------- */
const GREET = /^(hi+|hello+|hey+|hai|helo|namaste|namaskar|namaskaram|vanakkam|salaam|salam|menu|start|help me|0|హాయ్|హలో|నమస్తే|నమస్కారం|మెనూ|नमस्ते|नमस्कार|हाय|हैलो|मेन्यू|வணக்கம்|ஹாய்|ನಮಸ್ಕಾರ|ಹಾಯ್|നമസ്കാരം|ഹായ്|নমস্কার|হাই|নমস্তে|નમસ્તે|હાય)$/i;
const OPTION_KEYS = ['o1', 'o2', 'o3', 'o4', 'o5'];
const fill = (s, admin, n) => s.replace('{admin}', admin).replace('{n}', n == null ? '' : Number(n).toLocaleString('en-IN'));
export const menuOptions = lang => OPTION_KEYS.map((k, i) => (i + 1) + '. ' + pick(FLOW[k], lang));
/** Which menu option a message picks (number, or a tapped button label in any language), with that label's language. */
function optionOf(text, inMenu) {
  const t = clean(text, 80).toLowerCase().replace(/^(\d)[.)]?\s*/, '$1. ');
  const n = t.match(/^([1-5])\.?\s*$/);
  if (n && inMenu) return { i: +n[1] - 1, lang: null };
  for (const [i, k] of OPTION_KEYS.entries()) for (const [lang, label] of Object.entries(FLOW[k])) {
    const l = label.toLowerCase();
    if (t === l || t === (i + 1) + '. ' + l) return { i, lang };
  }
  return null;
}
const DIGITS = { '०': 0, '१': 1, '२': 2, '३': 3, '४': 4, '५': 5, '६': 6, '७': 7, '८': 8, '९': 9, '౦': 0, '౧': 1, '౨': 2, '౩': 3, '౪': 4, '౫': 5, '౬': 6, '౭': 7, '౮': 8, '౯': 9 };
export function pointsIn(text) {
  const s = String(text || '').replace(/[०-९౦-౯]/g, d => DIGITS[d]).replace(/(\d),(?=\d)/g, '$1');
  const m = s.match(/\d+(?:\.\d+)?\s*(k|thousand|lakh|lac)?/i); if (!m) return null;
  let n = parseFloat(m[0]); const unit = (m[1] || '').toLowerCase();
  if (unit === 'k' || unit === 'thousand') n *= 1000; if (unit === 'lakh' || unit === 'lac') n *= 100000;
  n = Math.round(n);
  return Number.isSafeInteger(n) && n > 0 && n <= 10_000_000 ? n : null;
}
const STEP_TTL = 30 * 60_000;
/**
 * The bot's answer to a Player's message, in the Player's language.
 * Returns { replies:[{text, options?, request?, handover?}], lang, state } or null (no reply).
 * Requests (new account, points refill, points return, other issue) are messages for the Admin to act on.
 * The bot never pays, sends money or WhatsApp messages; points have no cash value.
 */
export function botReply(room, settings, text, manager, now = Date.now()) {
  if (!settings?.enabled) return null;
  const st = room?.bot && now - (room.bot.at || 0) < STEP_TTL ? room.bot : {};
  const admin = manager.name || manager.id;
  const opt = optionOf(text, st.step === 'menu' || st.step === 'help');
  const numeric = /^[\s\d०-९౦-౯.,kK]+$/.test(String(text));
  const seen = detectLang(text);
  // Numbers, menu numbers and plain-English-looking words inside a flow keep the language the Player has been using.
  const lang = opt?.lang || (numeric || opt || (seen === 'en' && st.lang && (st.step || /^[a-z\s]{1,20}$/i.test(String(text).trim()))) ? st.lang || 'en' : seen);
  const out = (replies, step) => ({ replies, lang, state: { step: step || null, lang, at: now } });
  const T = k => pick(FLOW[k], lang);
  if (GREET.test(clean(text, 40).replace(/[!.?,]+$/g, ''))) return out([{ text: T('menu'), options: menuOptions(lang) }], 'menu');
  if (opt) {
    if (opt.i === 0) return out([{ text: fill(T('newacc'), admin) }], 'newacc');
    if (opt.i === 1) return out([{ text: T('refill') }], 'refill');
    if (opt.i === 2) return out([{ text: T('withdraw') }], 'withdraw');
    if (opt.i === 3) return out([{ text: fill(T('other'), admin) }], 'other');
    return out([{ text: T('help'), options: quickQuestions(settings, lang) }], 'help');
  }
  if (st.step === 'newacc') return out([{ text: fill(T('newaccDone'), admin), request: { kind: 'account', text: clean(text, 300) } }]);
  if (st.step === 'refill' || st.step === 'withdraw') {
    const n = pointsIn(text);
    if (!n) return out([{ text: T('number') }], st.step);
    return out([{ text: fill(T(st.step === 'refill' ? 'refillDone' : 'withdrawDone'), admin, n), request: { kind: st.step === 'refill' ? 'refill' : 'return', points: n } }]);
  }
  const hit = answerFor(settings.faq || [], text);
  if (st.step === 'other') {
    const replies = hit ? [{ text: pick(hit.a, lang) }] : [];
    replies.push({ text: fill(T('otherDone'), admin), request: { kind: 'issue', text: clean(text, 300) } });
    return out(replies);
  }
  if (hit) return out([{ text: pick(hit.a, lang) }], st.step === 'help' ? 'help' : null);
  const msgs = room?.msgs || [];
  const lastHandover = msgs.filter(m => m.bot && m.handover).at(-1)?.at || 0;
  const lastManager = msgs.filter(m => m.from === manager.id).at(-1)?.at || 0;
  if (now - lastHandover < 20 * 60_000 || now - lastManager < 10 * 60_000) return null;
  return out([{ text: fill(pick(HANDOVER, lang), admin), handover: true, options: menuOptions(lang) }], 'menu');
}
