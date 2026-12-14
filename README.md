# ThePower — Arcane Chemistry Duel Prototype

Prototipe browser game duel penyihir 1v1 berbasis **Three.js (3D Angled Top-Down)** dengan **Headless 2D XZ Simulation**, **Property-Tag Chemistry Engine** (6 elemen), dan **Sandbox Skill Crafter** (1 Selectable Basic Attack + 3 Custom Skills berbasis rumus Mana matematis).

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

## Kontrol Utama

- `W A S D` / Panah: Gerak karakter
- **Mouse**: Bidik (raycast langsung ke lantai arena 3D)
- **Klik Kiri (`LMB`)**: Basic Attack pilihan (`0 Mana`, memulihkan `+4` s/d `+6 Mana` setiap hit & menaikkan Hit Combo)
- `1` / `2` / `3`: Cast 3 Custom Skill
- `Tab` / `Esc`: Buka / tutup **Live Split-Screen Skill Crafter**
- `Q E R F T G` *(Playground Mode)*: Element Lab cepat untuk menguji 6 elemen (`Air`, `Api`, `Tanah`, `Angin`, `Es`, `Petir`)

## Chemistry Engine (4 Properti Fisik Universal)

Semua interaksi elemen diproses oleh `src/core/reactionEngine.ts` melalui 4 tag (`temperature`, `state`, `conductive`, `force`):

- **Air + Petir** (`conductive` + `electric`): Listrik menjalar otomatis via BFS ke seluruh genangan konduktor yang bersentuhan dan menyetrum lawan yang terkena status *Basah* (+40% damage).
- **Air + Api** (`liquid` + `temp >= +1`): Menguap menjadi **Kabut Uap (`steam`)** + adu Mana saat proyektil bertabrakan.
- **Air + Es** (`liquid` + `temp <= -1`): Membeku menjadi **Lantai Es licin (`ice`)**; Es + Api mencair kembali menjadi genangan Air konduktor.
- **Tanah + Air**: Membentuk **Lumpur (`mud`)** yang memperlambat gerak.
- **Angin** (`force: push`): Mendorong & memperluas `gas` (Api/Uap), menggeser `liquid` (Air/Lumpur), dan tertahan oleh `solid` (Tanah/Es).
- **Spell Clash**: Proyektil dan dinding lawan yang saling beradu dihitung dari selisih biaya Mana (`manaPower`).

## Kustomisasi BGM (Google Flow / Lyria 3.5)

Secara bawaan, game menjalankan **Procedural Arcane Duel BGM** (Web Audio API) lengkap dengan *combat audio ducking*. Jika ingin memakai musik hasil generate **Google Flow Music / Lyria 3.5**, cukup simpan file audio ke:

```text
public/audio/bgm.mp3
```

Engine `src/audio/bgmManager.ts` akan memutarnya otomatis saat game dibuka dengan `?bgm=custom`.
