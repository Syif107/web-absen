#!/usr/bin/env bash
# ============================================================
# Rilis migrasi fase26 -> fase30 untuk RelawanSync (web-absen).
# ------------------------------------------------------------
# Default: DRY-RUN. Tidak menyentuh database.
# Eksekusi nyata hanya dengan flag --jalankan.
#
# Yang dilakukan saat --jalankan:
#   1. cek prasyarat + status migrasi yang sudah ada
#   2. backup pg_dump + counts + sha256
#   3. uji restore backup ke database sementara, bandingkan counts
#   4. jalankan migrasi yang belum ada, berurutan, berhenti bila gagal
#   5. jalankan verifikasi read-only (deploy/scripts/verifikasi-rilis-fase26-30.sql)
#
# Yang TIDAK dilakukan: merge/push frontend, import data, mengubah data.
#
# Pemakaian di server:
#   bash rilis-fase26-30.sh --migrasi-dir /home/pustaka5/rilis-fase26-30/db
#   bash rilis-fase26-30.sh --migrasi-dir ... --jalankan
#
# Opsi:
#   --deploy-dir <dir>   folder berisi docker-compose.yml + .env
#                        (default: <repo>/deploy)
#   --migrasi-dir <dir>  folder berisi fase26..fase30 (default: <repo>/db)
#   --lewati-restore     lewati uji restore (tidak disarankan)
#   --jalankan           eksekusi nyata
# ============================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"
DEPLOY_DIR="$REPO_DIR/deploy"
MIGRASI_DIR="$REPO_DIR/db"
JALANKAN=false
UJI_RESTORE=true

while [[ $# -gt 0 ]]; do
    case "$1" in
        --deploy-dir) DEPLOY_DIR="$2"; shift 2 ;;
        --migrasi-dir) MIGRASI_DIR="$2"; shift 2 ;;
        --lewati-restore) UJI_RESTORE=false; shift ;;
        --jalankan) JALANKAN=true; shift ;;
        -h|--help) sed -n '2,30p' "$0"; exit 0 ;;
        *) echo "Opsi tidak dikenal: $1"; exit 1 ;;
    esac
done

MIGRASI=(
    "fase26_master_identitas_relawan.sql"
    "fase27_daftar_ulang.sql"
    "fase28_zona_pusat_otonom.sql"
    "fase29_resolver_zona_pusat.sql"
)

COMPOSE=(docker compose --env-file "$DEPLOY_DIR/.env" -f "$DEPLOY_DIR/docker-compose.yml")
PSQL=("${COMPOSE[@]}" exec -T db psql -U postgres -d postgres)
VERIFIKASI="$SCRIPT_DIR/verifikasi-rilis-fase26-29.sql"

die() { echo "GAGAL: $*" >&2; exit 1; }

# ---------- 1. Prasyarat ----------
[[ -f "$DEPLOY_DIR/docker-compose.yml" ]] || die "docker-compose.yml tidak ada di $DEPLOY_DIR"
[[ -f "$DEPLOY_DIR/.env" ]] || die ".env tidak ada di $DEPLOY_DIR"
[[ -f "$VERIFIKASI" ]] || die "file verifikasi tidak ada: $VERIFIKASI"
for f in "${MIGRASI[@]}"; do
    [[ -s "$MIGRASI_DIR/$f" ]] || die "migrasi tidak ditemukan/kosong: $MIGRASI_DIR/$f"
done
docker compose version >/dev/null 2>&1 || die "docker compose plugin tidak tersedia"
"${COMPOSE[@]}" ps db >/dev/null 2>&1 || die "container db tidak bisa diakses"

sql() { "${PSQL[@]}" -Atc "$1"; }

echo "==> Status database"
sql "select 'master_relawan=' || count(*) from public.master_relawan"

# ---------- 2. Deteksi status migrasi ----------
kolom_ada() {
    [[ "$(sql "select count(*) from information_schema.columns
        where table_schema='public' and table_name='master_relawan' and column_name='$1'")" == "1" ]]
}
constraint_pusat() {
    [[ "$(sql "select count(*) from pg_constraint
        where conrelid='public.master_relawan'::regclass
          and conname='master_relawan_zona_asal_check'
          and pg_get_constraintdef(oid) like '%zona_pusat_otonom%'")" == "1" ]]
}
resolver_pusat() {
    [[ "$(sql "select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace
        where n.nspname='public' and p.proname='wilayah_personel_terpadu'
          and pg_get_functiondef(p.oid) like '%zona_pusat_otonom%'")" == "1" ]]
}

F26=false; F27=false; F28=false; F29=false
kolom_ada nik && sql "select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname='simpan_personel_v5'" | grep -q '^1$' && F26=true
kolom_ada status_pendaftaran && F27=true
constraint_pusat && F28=true
resolver_pusat && F29=true

echo "==> Migrasi terpasang: fase26=$F26 fase27=$F27 fase28=$F28 fase29=$F29"

if [[ "$F27" == true && "$F26" == false ]]; then
    die "status tidak konsisten: fase27 sudah ada tetapi fase26 belum. Periksa manual sebelum melanjutkan."
fi
if [[ "$F28" == true && "$F27" == false ]]; then
    die "status tidak konsisten: fase28 sudah ada tetapi fase27 belum. Periksa manual."
fi

ANTRIAN=()
[[ "$F26" == false ]] && ANTRIAN+=("${MIGRASI[0]}")
[[ "$F27" == false ]] && ANTRIAN+=("${MIGRASI[1]}")
[[ "$F28" == false ]] && ANTRIAN+=("${MIGRASI[2]}")
[[ "$F29" == false ]] && ANTRIAN+=("${MIGRASI[3]}")

if [[ ${#ANTRIAN[@]} -eq 0 ]]; then
    echo "==> Semua migrasi fase26-29 sudah terpasang. Tidak ada yang dijalankan."
    echo "==> Menjalankan verifikasi read-only"
    "${PSQL[@]}" -v ON_ERROR_STOP=1 < "$VERIFIKASI"
    exit 0
fi

echo "==> Akan dijalankan (berurutan):"
for f in "${ANTRIAN[@]}"; do
    echo "    - $f  (sha256 $(sha256sum "$MIGRASI_DIR/$f" | cut -c1-12))"
done

if [[ "$JALANKAN" != true ]]; then
    echo ""
    echo "DRY-RUN selesai. Tidak ada perubahan. Ulangi dengan --jalankan untuk eksekusi."
    exit 0
fi

# ---------- 3. Backup + uji restore ----------
STAMP="$(date +%Y%m%d-%H%M%S)"
BACKUP_DIR="$DEPLOY_DIR/backup/rilis-$STAMP"
umask 077
mkdir -p "$BACKUP_DIR"

echo "==> Backup ke $BACKUP_DIR"
"${COMPOSE[@]}" exec -T db pg_dump -U postgres -d postgres \
    --schema=public --format=custom --no-owner --no-privileges \
    --no-publications --no-subscriptions > "$BACKUP_DIR/public.dump"
"${COMPOSE[@]}" exec -T db pg_dump -U postgres -d postgres \
    --data-only --table=auth.users --table=auth.identities --column-inserts \
    > "$BACKUP_DIR/auth_users.sql"
[[ -s "$BACKUP_DIR/public.dump" ]] || die "hasil pg_dump kosong"
(cd "$BACKUP_DIR" && sha256sum public.dump auth_users.sql > sha256.txt)

COUNT_PROD="$(sql "select 'master_relawan=' || count(*) from public.master_relawan
    union all select 'log_absensi=' || count(*) from public.log_absensi order by 1")"
printf '%s\n' "$COUNT_PROD" > "$BACKUP_DIR/counts.txt"
echo "$COUNT_PROD" | sed 's/^/    /'

if [[ "$UJI_RESTORE" == true ]]; then
    DB_UJI="restore_uji_${STAMP//-/_}"
    echo "==> Uji restore ke database sementara $DB_UJI"
    sql "drop database if exists $DB_UJI" >/dev/null
    sql "create database $DB_UJI" >/dev/null
    "${COMPOSE[@]}" exec -T db pg_restore -U postgres -d "$DB_UJI" \
        --no-owner --no-privileges < "$BACKUP_DIR/public.dump"
    COUNT_UJI="$("${COMPOSE[@]}" exec -T db psql -U postgres -d "$DB_UJI" -Atc \
        "select 'master_relawan=' || count(*) from public.master_relawan
         union all select 'log_absensi=' || count(*) from public.log_absensi order by 1")"
    if [[ "$COUNT_UJI" != "$COUNT_PROD" ]]; then
        sql "drop database if exists $DB_UJI" >/dev/null || true
        die "jumlah data hasil restore berbeda dengan produksi. Backup: $BACKUP_DIR"
    fi
    sql "drop database if exists $DB_UJI" >/dev/null
    echo "    restore cocok dengan produksi"
fi

# ---------- 4. Jalankan migrasi ----------
for f in "${ANTRIAN[@]}"; do
    echo ""
    echo "==> Menjalankan $f"
    if ! "${PSQL[@]}" -v ON_ERROR_STOP=1 < "$MIGRASI_DIR/$f"; then
        die "$f gagal. Database TIDAK di-rollback otomatis.
     Backup: $BACKUP_DIR
     Periksa error di atas, lalu pulihkan dengan prosedur di deploy/RILIS-FASE26-29.md bila perlu."
    fi
done

# ---------- 5. Verifikasi ----------
echo ""
echo "==> Verifikasi pasca-migrasi"
"${PSQL[@]}" -v ON_ERROR_STOP=1 < "$VERIFIKASI"

echo ""
echo "==> Selesai. Migrasi terpasang; data TIDAK diubah dan frontend TIDAK dideploy."
echo "    Backup: $BACKUP_DIR"
echo "    Langkah berikutnya: merge/push frontend, lalu uji import dengan 5 baris contoh."
