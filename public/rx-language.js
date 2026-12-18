// Output labels and timing choices. Free-text directions are supplied by the prescriber.
const translations = {
  en: ["English", "Prescription", "Dose", "Timing", "Duration", "Instructions", "Morning", "Midday", "Evening", "Bedtime"],
  hi: ["हिन्दी", "दवा की पर्ची", "खुराक", "समय", "अवधि", "निर्देश", "सुबह", "दोपहर", "शाम", "सोने से पहले"],
  bn: ["বাংলা", "প্রেসক্রিপশন", "মাত্রা", "সময়", "মেয়াদ", "নির্দেশনা", "সকাল", "দুপুর", "সন্ধ্যা", "ঘুমানোর আগে"],
  mr: ["मराठी", "औषधपत्र", "मात्रा", "वेळ", "कालावधी", "सूचना", "सकाळ", "दुपार", "संध्याकाळ", "झोपण्यापूर्वी"],
  gu: ["ગુજરાતી", "દવાનું પ્રિસ્ક્રિપ્શન", "માત્રા", "સમય", "અવધિ", "સૂચનાઓ", "સવાર", "બપોર", "સાંજ", "સૂતાં પહેલાં"],
  pa: ["ਪੰਜਾਬੀ", "ਦਵਾਈ ਦੀ ਪਰਚੀ", "ਖੁਰਾਕ", "ਸਮਾਂ", "ਮਿਆਦ", "ਹਦਾਇਤਾਂ", "ਸਵੇਰ", "ਦੁਪਹਿਰ", "ਸ਼ਾਮ", "ਸੌਣ ਤੋਂ ਪਹਿਲਾਂ"],
  ta: ["தமிழ்", "மருந்துச் சீட்டு", "மருந்தளவு", "நேரம்", "கால அளவு", "வழிமுறைகள்", "காலை", "நண்பகல்", "மாலை", "தூங்கும் முன்"],
  te: ["తెలుగు", "మందుల చీటీ", "మోతాదు", "సమయం", "వ్యవధి", "సూచనలు", "ఉదయం", "మధ్యాహ్నం", "సాయంత్రం", "నిద్రకు ముందు"],
  kn: ["ಕನ್ನಡ", "ಔಷಧ ಚೀಟಿ", "ಪ್ರಮಾಣ", "ಸಮಯ", "ಅವಧಿ", "ಸೂಚನೆಗಳು", "ಬೆಳಿಗ್ಗೆ", "ಮಧ್ಯಾಹ್ನ", "ಸಂಜೆ", "ಮಲಗುವ ಮುನ್ನ"],
  ml: ["മലയാളം", "മരുന്ന് കുറിപ്പ്", "ഡോസ്", "സമയം", "കാലാവധി", "നിർദ്ദേശങ്ങൾ", "രാവിലെ", "ഉച്ചയ്ക്ക്", "വൈകുന്നേരം", "ഉറങ്ങുന്നതിന് മുമ്പ്"],
  or: ["ଓଡ଼ିଆ", "ଔଷଧ ପତ୍ର", "ମାତ୍ରା", "ସମୟ", "ଅବଧି", "ନିର୍ଦ୍ଦେଶ", "ସକାଳ", "ମଧ୍ୟାହ୍ନ", "ସନ୍ଧ୍ୟା", "ଶୋଇବା ପୂର୍ବରୁ"],
  as: ["অসমীয়া", "ঔষধৰ প্ৰেছক্ৰিপচন", "মাত্ৰা", "সময়", "সময়সীমা", "নিৰ্দেশনা", "পুৱা", "দুপৰীয়া", "সন্ধিয়া", "শোৱাৰ আগতে"],
  ur: ["اردو", "نسخہ", "خوراک", "وقت", "مدت", "ہدایات", "صبح", "دوپہر", "شام", "سونے سے پہلے"],
  ne: ["नेपाली", "औषधिको पर्चा", "मात्रा", "समय", "अवधि", "निर्देशन", "बिहान", "दिउँसो", "साँझ", "सुत्नुअघि"],
  kok: ["कोंकणी", "औषधाची चिट्ठी", "मात्रा", "वेळ", "कालावधी", "सुचोवण्यो", "सकाळीं", "दनपारां", "सांजेर", "न्हिदचे पयलीं"],
};

export const timingKeys = ["morning", "midday", "evening", "bedtime"];
export const mealKeys = ["", "before", "with", "after"];
const mealDirections = {
  en: ["Before food", "With food", "After food"],
  hi: ["खाने से पहले", "खाने के साथ", "खाने के बाद"],
  bn: ["খাবারের আগে", "খাবারের সঙ্গে", "খাবারের পরে"],
  mr: ["जेवणाआधी", "जेवणासोबत", "जेवणानंतर"],
  gu: ["જમતાં પહેલાં", "જમવા સાથે", "જમ્યા પછી"],
  pa: ["ਖਾਣੇ ਤੋਂ ਪਹਿਲਾਂ", "ਖਾਣੇ ਨਾਲ", "ਖਾਣੇ ਤੋਂ ਬਾਅਦ"],
  ta: ["உணவுக்கு முன்", "உணவுடன்", "உணவுக்குப் பின்"],
  te: ["భోజనానికి ముందు", "భోజనంతో పాటు", "భోజనం తర్వాత"],
  kn: ["ಊಟದ ಮೊದಲು", "ಊಟದೊಂದಿಗೆ", "ಊಟದ ನಂತರ"],
  ml: ["ഭക്ഷണത്തിന് മുമ്പ്", "ഭക്ഷണത്തോടൊപ്പം", "ഭക്ഷണത്തിന് ശേഷം"],
  or: ["ଖାଇବା ପୂର୍ବରୁ", "ଖାଦ୍ୟ ସହିତ", "ଖାଇବା ପରେ"],
  as: ["খাদ্য খোৱাৰ আগতে", "খাদ্যৰ সৈতে", "খাদ্য খোৱাৰ পাছত"],
  ur: ["کھانے سے پہلے", "کھانے کے ساتھ", "کھانے کے بعد"],
  ne: ["खाना खानुअघि", "खानासँगै", "खाना खाएपछि"],
  kok: ["जेवणा पयलीं", "जेवणा वांगडा", "जेवणा उपरांत"],
};
export const languages = Object.entries(translations).map(([code, [name]]) => [code, name]);
export const validLanguage = (code) => typeof code === "string" && Object.hasOwn(translations, code);

export function rxLabels(code) {
  const [, title, dose, timing, duration, instructions, ...times] = translations[code] ?? translations.en;
  const meals = mealDirections[code] ?? mealDirections.en;
  return { title, dose, timing, duration, instructions, times: Object.fromEntries(timingKeys.map((key, i) => [key, times[i]])),
    meals: Object.fromEntries(mealKeys.slice(1).map((key, i) => [key, meals[i]])) };
}

export function medicineName(row) {
  return [row.generic, row.brand && `(${row.brand})`, row.strength, row.form].filter(Boolean).join(" ");
}

export function printedMedicineName(row) {
  return medicineName({ ...row, generic: row.generic.toUpperCase() });
}

export function medicineDirections(row, labels) {
  return [[labels.dose, row.dose], [labels.timing, row.timing.map((key) => labels.times[key]).join(" · ")],
    [labels.duration, row.duration], [labels.instructions, [labels.meals[row.meal], row.instructions].filter(Boolean).join(" · ")]]
    .filter(([, value]) => value);
}
