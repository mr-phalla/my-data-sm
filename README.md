# StockFlow

## ការរៀបចំម្តងដំបូង (ត្រូវការ Supabase project owner)

ការរៀបចំនេះធ្វើតែម្តងប៉ុណ្ណោះ។ ក្រោយ Deploy រួច៖

- **Telegram** ផ្ញើសារទៅគណនីរបស់ម្ចាស់កម្មវិធីដែលបានអនុញ្ញាតតែប៉ុណ្ណោះ។
- **Link ម៉ូយ**៖ ស្វែងរកប្រវត្តិទិញតាមលេខទូរស័ព្ទ។ មិនមាន OTP ឬចុះឈ្មោះទេ។
- **Link ក្រុមការងារ**៖ វាយឈ្មោះដើម្បីបង្ហាញ Dropdown ជ្រើសអតិថិជន រួចមើលឈ្មោះ លេខទូរស័ព្ទ អាសយដ្ឋាន និងដំណាំរហូតដល់ ៣ ប្រភេទ ព្រមទាំងទំហំដី (ហិកតា) ឬចំនួនដើមនៃដំណាំនីមួយៗ។ ចែករំលែក Link នេះតែក្រុមការងារ។
- ការស្វែងរកលើ Link ទាំងពីរធ្វើនៅ Server និងមានកំណត់ 10 ដងក្នុងមួយនាទីក្នុងមួយ IP។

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
npx supabase db push --remote
npx supabase functions deploy send-telegram
npx supabase functions deploy client-sales-history
npx supabase functions deploy telegram-bot
```

`SUPABASE_SERVICE_ROLE_KEY` សម្រាប់ Function ស្វែងរកភ្ញៀវ ត្រូវទុកនៅ Supabase Server ប៉ុណ្ណោះ—កុំដាក់ក្នុង `app.js`។

### Telegram Bot Menu

`telegram-bot` ប្រើមីនុយ `/start` សម្រាប់:

- ប្រវត្តិអតិថិជនតាមឈ្មោះ/លេខទូរស័ព្ទ និងកាលបរិច្ឆេទ
- របាយការណ៍លក់ថ្ងៃនេះ
- សរុបបំណុល
- ស្វែងរកអតិថិជន
- របាយការណ៍លក់ប្រចាំខែ

ក្នុង Supabase → **Edge Functions → Secrets** បន្ថែម:

- `TELEGRAM_WEBHOOK_SECRET`: អក្សរសម្ងាត់សម្រាប់បញ្ជាក់ថា update មកពី Telegram
- `TELEGRAM_CHAT_ID`: Chat ID ដែល Bot អនុញ្ញាតឲ្យប្រើ

ក្រោយ Deploy Function រួច ដាក់ទិន្នន័យ Webhook ដោយប្រើ Bot token និង secret:

```text
https://api.telegram.org/bot<BOT_TOKEN>/setWebhook?url=https://<PROJECT_REF>.supabase.co/functions/v1/telegram-bot&secret_token=<TELEGRAM_WEBHOOK_SECRET>
```

បើក URL ខាងលើក្នុង Browser មួយភ្លាម។ លទ្ធផលត្រូវមាន `"ok":true`។
Bot នឹងឆ្លើយតបតែ Chat ID ដែលមានក្នុង `TELEGRAM_CHAT_ID` ប៉ុណ្ណោះ។

## Backup និង Restore

Backup JSON រួមមានការលក់ អតិថិជន ផលិតផល ចំណាយ និងបង្កាន់ដៃ។ Restore ជំនួសទិន្នន័យបច្ចុប្បន្នទាំងមូល ដូច្នេះទាញយក Backup ថ្មីមុន Restore រាល់ពេល។
