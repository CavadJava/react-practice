# S3 — elan şəkilləri (`s3://autopulse.teslahubs/masinbaz.az/listings/`)

Brauzer şəkli **birbaşa S3-ə** yükləyir (presigned POST). API yalnız 5 dəqiqəlik policy imzalayır:
dəqiq key, dəqiq Content-Type, 1 B – 8 MB.

## Bir dəfəlik quraşdırma
```bash
B=autopulse.teslahubs
# 1. IAM user/role (API serveri üçün) — yalnız bu prefiksə PutObject
aws iam put-user-policy --user-name masinbaz-api --policy-name s3-listing-photos --policy-document file://iam-api-uploader.json
# 2. CORS — brauzerdən POST üçün (origin siyahısını yoxla!)
aws s3api put-bucket-cors --bucket $B --cors-configuration file://s3-cors.json
# 3. Şəkillərə ictimai oxuma (yalnız masinbaz.az/listings/*).
#    Bucket-də "Block Public Access" aktivdirsə, əvvəlcə BlockPublicPolicy/RestrictPublicBuckets söndürülməlidir.
aws s3api put-bucket-policy --bucket $B --policy file://bucket-policy-public-read.json
```
Diqqət: `put-bucket-cors` və `put-bucket-policy` bucket-in **mövcud** CORS/policy-sini əvəz edir.
Bucket başqa layihələr (autopulse) üçün də istifadə olunursa, əvvəlcə `get-bucket-cors` / `get-bucket-policy` ilə baxıb birləşdirin.

İctimai bucket əvəzinə CloudFront (OAC) istifadə edilsə: `S3_PUBLIC_BASE=https://<cdn-domain>` verin.

## API env
```
S3_BUCKET=autopulse.teslahubs
S3_PREFIX=masinbaz.az/
AWS_REGION=eu-north-1
AWS_ACCESS_KEY_ID=...        # EC2/ECS-də role varsa lazım deyil
AWS_SECRET_ACCESS_KEY=...
S3_PUBLIC_BASE=              # boş: https://s3.eu-north-1.amazonaws.com/autopulse.teslahubs
```
`S3_BUCKET` boşdursa, köhnə rejim (`/api/uploads`, lokal disk) işləyir.
