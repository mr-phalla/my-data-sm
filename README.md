# StockFlow

## ការរៀបចំម្តងដំបូង (ត្រូវការ Supabase project owner)

ការរៀបចំនេះធ្វើតែម្តងប៉ុណ្ណោះ។ ក្រោយ Deploy រួច៖

- **Telegram** ផ្ញើសារទៅគណនីរបស់ម្ចាស់កម្មវិធីដែលបានអនុញ្ញាតតែប៉ុណ្ណោះ។
- **Link ភ្ញៀវ** នៅតែសាមញ្ញ៖ បើក Link → បញ្ចូលលេខទូរស័ព្ទ → មើលប្រវត្តិទិញ។ មិនមាន OTP ឬចុះឈ្មោះទេ។
- ការស្វែងរកភ្ញៀវធ្វើនៅ Server និងមានកំណត់ 10 ដងក្នុងមួយនាទីក្នុងមួយ IP។

### 1. បិទការបង្កើតគណនីសាធារណៈ

ក្នុង Supabase Dashboard → **Authentication → Sign In / Providers**, បិទ
**Allow new users to sign up**។ កម្មវិធីនេះប្រើតែគណនីអ្នកគ្រប់គ្រងដែលមានស្រាប់។
Migration នឹងអនុញ្ញាតឲ្យតែអ្នកដែល Login រួចចូលប្រើតារាងទិន្នន័យ។

### 2. ចូលទៅ Supabase project

បើមិនទាន់មាន Supabase CLI អាចប្រើ `npx` ដោយមិនចាំបាច់ដំឡើងជាសកល៖

```powershell
npx supabase login
npx supabase link --project-ref <project-ref>
```

យក `project-ref` ពី URL របស់ Supabase project (អក្សរនៅមុខ `.supabase.co`)។

### 3. ប្តូរ Telegram token និងរក្សាទុក Secrets

Token ចាស់ធ្លាប់នៅក្នុង JavaScript របស់ Browser។ សូមចូល Telegram BotFather ដើម្បី revoke token ចាស់ និងបង្កើតថ្មី។

ក្នុង Supabase Dashboard → **Edge Functions → Secrets**, កំណត់៖

- `TELEGRAM_BOT_TOKEN` = token ថ្មី
- `TELEGRAM_CHAT_ID` = គោលដៅ Telegram របស់អ្នក
- `TELEGRAM_ALLOWED_EMAILS` = Email គណនី Supabase Auth របស់អ្នកតែម្នាក់

`TELEGRAM_ALLOWED_EMAILS` ជាជម្រើស។ បើមិនបានកំណត់ សម្រាប់គណនី Supabase Auth
ដែល Login រួចនឹងអាចផ្ញើ Telegram បាន។ បើមានតម្លៃ នឹងឲ្យតែ Email ដែលមានក្នុង
បញ្ជីនេះប៉ុណ្ណោះ។

កុំដាក់ token ក្នុងកូដ ឬផ្ញើតាម Chat។

### 4. ដាក់ Database និង Functions ឲ្យដំណើរការ

រត់ពី PowerShell នៅក្នុង Folder របស់កម្មវិធី៖

```powershell
npx supabase db push
npx supabase functions deploy send-telegram
npx supabase functions deploy client-sales-history
```

`SUPABASE_SERVICE_ROLE_KEY` សម្រាប់ Function ស្វែងរកភ្ញៀវ ត្រូវទុកនៅ Supabase Server ប៉ុណ្ណោះ—កុំដាក់ក្នុង `app.js`។

## Backup និង Restore

Backup JSON រួមមានការលក់ អតិថិជន ផលិតផល ចំណាយ និងបង្កាន់ដៃ។ Restore ជំនួសទិន្នន័យបច្ចុប្បន្នទាំងមូល ដូច្នេះទាញយក Backup ថ្មីមុន Restore រាល់ពេល។
