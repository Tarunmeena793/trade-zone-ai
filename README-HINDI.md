# ट्रेड ज़ोन AI — वेबसाइट लाइव करने के आसान कदम

इस फ़ोल्डर में 4 चीज़ें हैं:
- index.html — पूरी वेबसाइट (चार्ट, ज़ोन, भाषा, बोलकर बताना)
- api/candles.js — शेयर, इंडेक्स, गोल्ड और फ़ॉरेक्स का लाइव डेटा लाता है (Yahoo Finance)
- api/ask.js — AI से सवाल-जवाब (Claude API)
- package.json — Vercel के लिए ज़रूरी छोटी फ़ाइल

क्रिप्टो का लाइव भाव वेबसाइट सीधे Binance से लाती है। "TradingView" बटन दबाने पर TradingView का असली लाइव चार्ट खुलता है (ये सिर्फ़ आपकी अपनी वेबसाइट पर चलेगा)। ऊपर "बोलकर अलर्ट" चालू करने पर, भाव लिक्विडिटी या ज़ोन पर पहुँचते ही वेबसाइट बोलकर बताती है।

## 1. GitHub पर कोड रखें (एक बार)
1. github.com पर मुफ़्त अकाउंट बनाएँ।
2. ऊपर "+" → "New repository" → नाम: trade-zone-ai → "Create repository"।
3. "uploading an existing file" पर क्लिक करें, और इस फ़ोल्डर की सारी फ़ाइलें (api फ़ोल्डर समेत) खींचकर डाल दें → "Commit changes"।

## 2. Vercel पर वेबसाइट चलाएँ (एक बार)
1. vercel.com पर "Continue with GitHub" से लॉग-इन करें।
2. "Add New → Project" → trade-zone-ai चुनें → "Deploy"।
3. एक-दो मिनट में आपकी वेबसाइट एक .vercel.app लिंक पर चलने लगेगी।

## 3. AI चालू करें
1. console.anthropic.com पर अकाउंट बनाकर "API Keys" से नई key बनाएँ (इसमें पैसे लगते हैं, वहीं "Limits" में महीने की सीमा ज़रूर रखें)।
2. Vercel में अपना प्रोजेक्ट → Settings → Environment Variables → Name: ANTHROPIC_API_KEY, Value: आपकी key → Save।
3. Deployments → सबसे ऊपर वाले पर "…" → "Redeploy"।
ये key किसी को न दिखाएँ और कोड में न डालें।

## 4. GoDaddy का डोमेन जोड़ें
1. Vercel में प्रोजेक्ट → Settings → Domains → अपना डोमेन लिखें → Add।
2. Vercel जो रिकॉर्ड दिखाए (आमतौर पर A रिकॉर्ड और www के लिए CNAME), वही GoDaddy में डालें:
   GoDaddy → My Products → आपका डोमेन → DNS → Add New Record।
3. 10 मिनट से कुछ घंटे में डोमेन पर वेबसाइट खुलने लगेगी।

## बदलाव कैसे करें
Claude को बताइए क्या बदलना है, वो नई फ़ाइल देगा। GitHub में वही फ़ाइल खोलें → पेंसिल ✏️ → पुराना हटाकर नया पेस्ट करें
(या फ़ाइल दोबारा अपलोड करें) → "Commit changes"। Vercel अपने आप वेबसाइट अपडेट कर देगा।

## ध्यान रहे
- इंडियन मार्केट का डेटा लगभग 15 मिनट पीछे हो सकता है। बिल्कुल रियल-टाइम के लिए Zerodha/Upstox जैसी ब्रोकर API लगानी होगी।
- Yahoo Finance का ये तरीका आधिकारिक API नहीं है, कभी-कभी बंद हो सकता है; तब चार्ट पर "नमूना डेटा" दिखेगा।
- ये टूल रिसर्च के लिए है, निवेश सलाह नहीं।

## साइन-अप / लॉग-इन चालू करना (Supabase, मुफ़्त)
जब तक ये सेट नहीं होता, वेबसाइट बिना लॉग-इन के खुलती है।
1. supabase.com पर "Start your project" → GitHub से लॉग-इन → "New project" (नाम: tradezone, कोई भी पासवर्ड, Region: Mumbai)।
2. प्रोजेक्ट बनने के बाद: Project Settings → API (या "Data API")। वहाँ से दो चीज़ें कॉपी करें:
   - Project URL (जैसे https://abcd.supabase.co)
   - anon public key (लंबा कोड)। service_role key कभी न डालें।
3. Vercel → आपका प्रोजेक्ट → Settings → Environment Variables में दो नई लाइनें जोड़ें:
   - SUPABASE_URL = Project URL
   - SUPABASE_ANON_KEY = anon public key
   फिर Deployments → "…" → Redeploy।
4. Supabase में: Authentication → URL Configuration → Site URL में https://thetradingt.com डालें
   (ताकि "पासवर्ड भूल गए" वाला लिंक आपकी वेबसाइट पर खुले)।
5. फ़ोन नंबर से साइन-अप/पासवर्ड रीसेट के लिए SMS चाहिए: Authentication → Providers → Phone चालू करें
   और Twilio जैसा SMS प्रोवाइडर जोड़ें (इसमें SMS के पैसे लगते हैं)। ईमेल वाला तरीका बिना इसके चलता है।

## इस अपडेट में बदली फ़ाइलें
index.html, api/candles.js, api/ask.js और नई api/config.js। GitHub पर सबसे आसान तरीका:
repository खोलें → "Add file" → "Upload files" → फ़ोल्डर की सारी फ़ाइलें फिर से खींचकर डालें → "Commit changes"।
पुरानी फ़ाइलें अपने आप बदल जाएँगी।

## साफ़, असली इंसान जैसी आवाज़ (Google, ज़्यादातर मुफ़्त)
जब तक ये नहीं जोड़ते, वेबसाइट आपके ब्राउज़र की आवाज़ इस्तेमाल करती है (Edge में "Natural" आवाज़ें सबसे साफ़ हैं)।
1. console.cloud.google.com खोलें → ऊपर से नया प्रोजेक्ट बनाएँ।
2. ऊपर सर्च में "Text-to-Speech API" लिखें → "Enable" दबाएँ (बिलिंग अकाउंट जोड़ना पड़ सकता है; हर महीने एक हद तक मुफ़्त है, उसके बाद पैसे लगते हैं — रेट Google की pricing पेज पर देखें)।
3. "APIs & Services" → "Credentials" → "Create credentials" → "API key"। फिर उस key को "Restrict key" से सिर्फ़ Text-to-Speech API तक सीमित कर दें।
4. Vercel → Settings → Environment Variables → GOOGLE_TTS_KEY = वो key → Save → Redeploy।
इसके बाद आवाज़ वाले मेन्यू में "महिला · HD / पुरुष · HD" वाली 8 आवाज़ें दिखेंगी।

## AI ट्रेड सिग्नल और "आज मार्केट में क्या है"
- दोनों के लिए ANTHROPIC_API_KEY ज़रूरी है (ऊपर का कदम 3)। Key न हो तो सिग्नल चार्ट के नियमों से बनते हैं, और ख़बरों की सिर्फ़ हेडलाइन दिखती हैं।
- "अपने आप सिग्नल" चालू रखने पर हर कुछ मिनट में AI को एक सवाल जाता है — इसमें API का ख़र्च लगता है। Anthropic Console में महीने की सीमा ज़रूर रखें।
- पिछले सिग्नल और उनका नतीजा (टारगेट/स्टॉप) उसी ब्राउज़र में सेव रहते हैं।

## इस अपडेट में नई फ़ाइलें
api/tts.js और api/news.js नई हैं; index.html और api/candles.js बदले हैं। पहले की तरह: GitHub → Add file → Upload files → पूरे फ़ोल्डर की सारी फ़ाइलें डालें → Commit changes।

## कितने लोग आ रहे हैं (Vercel Analytics)
वेबसाइट में इसकी लाइन पहले से डाल दी गई है। Vercel → आपका प्रोजेक्ट → बाईं तरफ़ "Analytics" → "Enable" दबाएँ।
फिर वहीं दिखेगा कि कितने लोग आए, किस देश से, और किस डिवाइस से।
