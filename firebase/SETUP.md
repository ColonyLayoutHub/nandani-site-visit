# Nandani Team App — Setup (ek baar, ~20 minute)

App ke links (GitHub Pages par):
- Login: `https://colonylayouthub.github.io/nandani-site-visit/team/`
- Admin panel: `.../team/admin.html` · Field app: `.../team/field.html` (login ke baad apne aap khulta hai)

## 1. Firebase project banayein
1. https://console.firebase.google.com par `sandeeppatidar509@gmail.com` se login karein → **Add project** → naam `nandani-team` → Analytics off → Create.
2. **Build → Authentication → Get started → Sign-in method → Email/Password → Enable → Save.**
3. **Build → Firestore Database → Create database** → location **asia-south1 (Mumbai)** → *Production mode* → Create.
   - **Rules** tab mein `firebase/firestore.rules` ka poora text paste karke **Publish**.
4. **Upgrade to Blaze plan** (neeche left "Spark" → Upgrade). Photos ke liye Storage aur Google Maps ke liye card lagana zaroori hai.
   Chhote use par bill aam taur par ₹0 rehta hai (free quota). **Budget alert ₹500** zaroor set karein.
5. **Build → Storage → Get started** → location same (asia-south1) → Production → Done.
   - **Rules** tab mein `firebase/storage.rules` paste karke **Publish**.
6. **Project settings (⚙) → General → Your apps → Web (</>)** → naam `team` → Register.
   Jo `firebaseConfig` dikhe, uski values `docs/team/config.js` mein `firebase:` ke andar bharein.
7. **Authentication → Settings → Authorized domains → Add domain:** `colonylayouthub.github.io`

## 2. Google Maps key (road km ke liye)
1. https://console.cloud.google.com → upar wahi project `nandani-team` chunein.
2. **APIs & Services → Library** → **Maps JavaScript API** Enable, **Routes API** Enable.
3. **APIs & Services → Credentials → Create credentials → API key.**
   - Key par click → **Application restrictions: Websites** → add `https://colonylayouthub.github.io/*`
   - **API restrictions:** sirf *Maps JavaScript API* aur *Routes API* chunein → Save.
4. Key ko `docs/team/config.js` mein `mapsKey:` par paste karein.
   (Key na ho to app free OSRM map se km nikalta hai aur "osrm" likhta hai; admin baad mein "Recalculate with Google" daba sakta hai.)

## 3. Pehla Admin
`.../team/` kholiye → **First-time setup** → Admin ID (jaise `admin`), naam, password → Create Admin.
Ab Admin panel → **Employees** mein har field engineer ka ID, password, base location (map link paste ya "use this device location") aur TA ₹/km bharein.

## Km kaise ginta hai
- Engineer **Start Day** dabata hai (GPS liya jaata hai; base se 1 km se door ho to admin ko tag dikhta hai).
- Har case par **📍 Reached** → GPS → pichhle point se Google road km: *Base → Visit 1 → Visit 2 → …*
- **Return to base · End day** → aakhri visit se base tak km → din ka total, TA = km × ₹/km.
- Admin → **Km & TA**: date range, engineer-wise summary, har din ka route, km edit (reason ke saath), **Monthly Excel** (Summary, Daily, Case-wise km, Route legs).

## Note
- Phone par location permission **Allow** karni hogi (Chrome → site settings → Location).
- Password reset: admin dusre ka password nahi badal sakta (Firebase ki suraksha). Bhoolne par purani ID *Inactive* karke nayi ID banayein. Employee khud **Password** link se apna password badal sakta hai.
