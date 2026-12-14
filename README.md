# ThePower — Arcane Chemistry Duel Prototype

Prototipe browser game duel penyihir 1v1 bergaya **Third-Person 3D Arena Fighter (*Naruto: Ultimate Ninja Storm*)** berbasis **Three.js** dengan **Headless 2D XZ Simulation**, **Property-Tag Chemistry Engine** (6 elemen), dan **Sandbox Skill Crafter** (1 Selectable Basic Attack + 3 Custom Skills berbasis rumus Mana matematis).

## Menjalankan Secara Lokal

```bash
npm install
npm run dev
```

Buka `http://127.0.0.1:5173` di browser.

Untuk menjalankan unit test & build produksi:

```bash
npm test
npm run build
```

## Kontrol Utama (Third-Person Lock-On)

- `W` / `S`: Maju mendekati lawan / mundur menjauhi lawan (relatif ke kamera Lock-On)
- `A` / `D`: *Circular Strafe* melingkar mengelilingi lawan
- **`Space`**: **Arcane Dash** (`2 MP / dash`, tanpa cooldown, *i-frames* `0.17s`): `W`/netral untuk **Rush Dash** ke lawan, `A/D/S` untuk **Ninja Side-Step / Back-Dash**
- **Klik Kiri (`LMB`)**: Basic Attack pilihan (`0 MP`, *soft homing lunge* melee, memulihkan `+4` s/d `+6 MP` tiap hit & menaikkan Hit Combo)
- **Tahan Klik Kanan (`RMB`)**: **Arcane Guard** (menahan 75% damage; bisa pecah / **Guard Break** bila Guard Gauge habis atau kena Heavy Skill / Petir)
- `Q` / `E` / `X`: Cast 3 Custom Skill (auto lock-on ke lawan)
- `Tab` / `Esc`: Buka / tutup **Live Split-Screen Skill Crafter**
- `1–6` *(Playground Mode)*: Element Lab cepat untuk menguji 6 elemen (`Air`, `Api`, `Tanah`, `Angin`, `Es`, `Petir`)

## Chemistry Engine (4 Properti Fisik Universal)

Semua interaksi elemen diproses oleh `src/core/reactionEngine.ts` melalui 4 tag (`temperature`, `state`, `conductive`, `force`):

- **Air + Petir** (`conductive` + `electric`): Listrik menjalar otomatis via BFS ke seluruh genangan konduktor yang bersentuhan dan menyetrum lawan yang terkena status *Basah* (+40% damage).
- **Air + Api** (`liquid` + `temp >= +1`): Menguap menjadi **Kabut Uap (`steam`)** + adu Mana saat proyektil bertabrakan.
- **Air + Es** (`liquid` + `temp <= -1`): Membeku menjadi **Lantai Es licin (`ice`)**; Es + Api mencair kembali menjadi genangan Air konduktor.
- **Tanah + Air**: Membentuk **Lumpur (`mud`)** yang memperlambat gerak.
- **Angin** (`force: push`): Mendorong & memperluas `gas` (Api/Uap), menggeser `liquid` (Air/Lumpur), dan tertahan oleh `solid` (Tanah/Es).
- **Spell Clash**: Proyektil dan dinding lawan yang saling beradu dihitung dari selisih biaya Mana (`manaPower`).

## Audio & BGM (Google Flow Music)

BGM utama menggunakan track instrumental **`Arcane Duel`** (`2:58`, 124 BPM) hasil generate **Google Flow Music** yang terpasang di `public/audio/arcane_duel.m4a`, lengkap dengan *fade-in*, peningkat intensitas saat `1v1 Duel`, dan *sidechain combat ducking* lewat `src/audio/bgmManager.ts` (dengan fallback otomatis ke procedural synth jika file gagal dimuat).
