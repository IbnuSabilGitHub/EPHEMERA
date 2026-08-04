# Product Requirements Document
# SNOWFLOW — From Tech Demo to Game

**Versi:** 1.6  
**Tanggal:** Agustus 2026  
**Status:** Disetujui — Siap Implementasi

---

## 1. Visi Produk

> *"Seorang penyihir salju yang kesepian menjelajahi padang tundra yang luas, meninggalkan jejak keindahan fana yang perlahan disapu kembali oleh angin."*

SNOWFLOW adalah sebuah **open-ended exploration game berbasis browser** yang memanfaatkan rendering salju real-time paling canggih yang pernah ada di web. Gameplay-nya berpusat pada satu kebebasan dan satu kenyataan: **jelajahi, bentuk, dan ciptakan — namun sadari bahwa keindahan itu hanya ada untuk sesaat.**

Tidak ada timer. Tidak ada game over. Yang ada hanyalah momen saat ini, mandala salju yang Anda ukir sebelum badai mengembalikannya menjadi murni.

---

## 2. Target Pemain

| Segmen | Deskripsi |
|---|---|
| **Pemain Utama** | 18–35 tahun, menyukai walking simulator, atmospheric games, dan browser games yang visually stunning |
| **Pemain Sekunder** | Developer / tech enthusiast yang ingin menunjukkan kemampuan WebGPU hardware mereka |
| **Platform** | Desktop browser (Chrome/Edge 113+, Firefox 141+, Safari 26+) dengan WebGPU |

---

## 3. Posisi Pasar

Mengisi celah yang belum ada: game **"satisfying open-world sandbox"** berkualitas AAA yang berjalan di browser tanpa install apapun. Referensi terdekat:

- *Journey* — eksplorasi padang terbuka, keindahan minimalis, no-pressure progression
- *Flower* (PS3/PC) — interaksi sederhana menghasilkan keindahan kompleks, bebas & zen
- *Minecraft Creative Mode* — kebebasan total, tujuan dari dalam diri pemain sendiri
- *Sky: Children of the Light* — progression melalui eksplorasi dan penemuan organik

---

## 4. Keadaan Saat Ini (Current State)

Codebase sudah memiliki fondasi teknikal luar biasa:

```
✅ Rendering salju photorealistic (WebGPU / WGSL)
✅ Terrain 870m radius dengan 1 draw call
✅ Deformasi salju persisten (berms, jejak kaki, trek surf)
✅ Karakter prosedural dengan 18-bone IK locomotion
✅ 5 spell: Sweep, Ribbon, Bloom, Crystallize, Vortex
✅ Snow-surf mode dengan wake wave fisika
✅ Post-processing AAA (TAA, bloom, DoF, god rays, AgX tonemap)
✅ Fisika lompat (Space) — baru ditambahkan
✅ Fisika inersia / momentum

❌ Tidak ada tujuan / goal
❌ Tidak ada progression atau sense of achievement
❌ Tidak ada musik / audio
❌ Tidak ada UI game (hanya overlay debug)
❌ Tidak ada reward yang memotivasi
❌ Tidak ada save/persistence
```

---

## 5. Konsep Game Core

### 5.1 Filosofi: "Ephemeral Canvas" (Kanvas yang Fana)

Pemain adalah seniman. Padang salju adalah kanvas. Namun, kanvas ini hidup.

**Kenyataan Dunia (Technical & Thematic):**
- Jejak tidaklah abadi. Angin secara perlahan menghaluskan dan menghapus ukiran yang ditinggalkan pemain (memudar dalam ~1 menit).
- Kanvas berfokus pada apa yang ada di sekitar pemain saat ini (radius dinamis). Jika pemain pergi terlalu jauh, salju di belakang sana kembali tertidur lelap.
- Ini mengajarkan konsep *zen*: nikmati proses mencipta, abadikan momennya, lalu relakan saat ia menghilang.

**Tidak ada:**
- Timer atau countdown
- Pressure untuk "menyelesaikan" peta

**Yang ada:**
- Dunia fana yang hidup dan bereaksi
- Tujuan organik yang muncul dari diri pemain
- Momen penciptaan yang berharga karena sifat sementaranya

### 5.2 Loop Utama: "Explore → Discover → Sculpt"

```
Explore      →  Pemain menjelajahi terrain, menemukan spot-spot indah,
                ngarai dune, lereng terjal, polos datar yang belum tersentuh

Discover     →  Milestone terbuka secara organik saat pemain mencoba sesuatu
                untuk pertama kalinya — bukan countdown, tapi momen penemuan

Sculpt       →  Pemain membentuk dunia sesuka hati menggunakan semua tool:
                trek kaki, surf wake, 5 spell, lompat, sprint

Contemplate  →  Kapan pun pemain mau, satu tombol menampilkan cinematic
                overhead view atas seluruh peta — "lihat apa yang telah kamu buat"
```

### 5.3 Sistem Tujuan: "Milestone & Mastery"

Menggantikan commission berbasis sesi, sistem **Milestone** bekerja secara persistens dan organik:

**Milestone** adalah pencapaian yang terbuka secara **natural saat pemain bermain** — bukan tugas yang diberikan di awal. Pemain baru *sadar* ada tujuan **setelah** melakukan sesuatu yang istimewa.

| Kategori | Contoh Milestone | Reward |
|---|---|---|
| 🎯 **Exploration** | "Jelajahi seluruh 4 kuadran terrain" | Unlock Night Mode |
| 🌊 **Surf Mastery** | "Pertahankan kecepatan >12 m/s selama 5 detik" | Visual: Robe berubah warna |
| ✨ **Spell Mastery** | "Gunakan Ribbon untuk meninggalkan jalur >50m tanpa putus" | Unlock spell variant |
| 🌀 **Combo Craft** | "Cast Bloom lalu Crystallize dalam 2 detik" | Unlock Combo Spell |
| 🏔️ **Technique** | "Lompat dari titik tertinggi terrain dan langsung surf saat mendarat" | Unlock cinematic filter |
| 🎨 **Artist** | "Deformasi >30% total luas terrain" | Unlock Snapshot Mode |

**Milestone tidak dimunculkan di depan pemain** — mereka hanya menemukan notifikasi halus "milestone baru terbuka" saat mencapainya. Ini menciptakan rasa penemuan yang genuine.

### 5.4 Field Score — Refleksi Momen Saat Ini

Field Score **bukan kompetisi akumulatif** — ia adalah cermin dari apa yang berhasil pemain komposisikan *di area sekitar mereka pada momen tersebut*. Ditampilkan hanya ketika pemain memintanya (menekan tombol Contemplate):

```
Field Score = f(
    Active Coverage × 0.30   -- % area sekitar yang saat ini sedang diukir
    Variety         × 0.25   -- ragam jenis deformasi yang masih aktif terlihat
    Artistry        × 0.25   -- simetri, pola, dan komposisi jejak yang tersisa
    Mastery         × 0.20   -- milestone yang telah dicapai (lifetime)
)
```

Score ditampilkan dalam **cinematic overhead view**, bukan layar skor biasa. Kamera naik perlahan ke atas, memperlihatkan seluruh jejak dari ketinggian, disertai musik yang mengembang.

---

## 6. Feature Requirements

### 6.1 MUST HAVE (v1.0)

#### F-01: Milestone System
Sistem pencapaian persistens tanpa timer. Milestone terbuka secara organik saat pemain melakukan aksi tertentu. Pemain bisa melihat seluruh daftar milestone kapan pun melalui panel Milestone di overlay.

**Acceptance Criteria:**
- Milestone tersimpan di `localStorage`, persisten antar sesi bermain
- Notifikasi milestone: teks sangat halus di edge layar, fade in/out dalam 2 detik
- **Milestone List Panel** tersedia di overlay (tab tersendiri) — menampilkan semua milestone, status completed/in-progress, dan deskripsi singkat cara mencapainya
- Progress milestone yang sedang berjalan ditampilkan di panel sebagai progress bar (e.g., "Surf Speed: 8.4 / 12 m/s ▓▓▓▒░")

#### F-02: Contemplate Mode (Cinematic Overhead)
Pemain bisa kapan pun menekan tombol `C` untuk memicu cinematic overhead view. Keberadaan tombol ini **diinformasikan di panel Controls** dalam overlay — bukan melalui hint yang muncul mid-gameplay agar imersi tidak terganggu.

- Kamera naik perlahan ke posisi orthographic-like dari atas
- Tampilkan seluruh deformasi terrain yang sudah dibuat
- **Field Score ditampilkan sebagai angka konkret** dengan breakdown per kategori (Coverage, Variety, Artistry, Mastery)
- Musik crescendo selama 8–10 detik
- Tekan `C` lagi atau klik untuk kembali bermain
- Tersedia tombol **"Reset Canvas"** di layar Contemplate untuk menghapus semua deformasi dan memulai kanvas baru

**Acceptance Criteria:**
- Transisi kamera smooth, tidak terasa abrupt
- Field Score dihitung ulang setiap kali Contemplate dipanggil dan ditampilkan sebagai angka (0–100 per kategori)
- Reset Canvas meminta konfirmasi satu kali, lalu terrain kembali ke kondisi pristine
- Mode bisa keluar kapan pun tanpa state corruption

#### F-03: Procedural Audio System
Seluruh audio dihasilkan **sepenuhnya secara generatif/prosedural via Web Audio API** — tidak ada file audio eksternal, konsisten dengan filosofi zero-assets project.

**Layers:**
- **Wind ambience** — `BiquadFilterNode` noise yang dimodulasi oleh kecepatan karakter dan `surf` blend
- **Footstep snow crunch** — burst noise pendek per langkah, pitch dan gain divariasikan secara acak kecil
- **Spell audio** — setiap spell memiliki signature: Sweep (low whoosh), Ribbon (flowing sine sweep), Bloom (deep thud + shimmer), Crystallize (high glass ping), Vortex (rising drone)
- **Surf audio** — wake swoosh menggunakan filtered noise yang gain-nya terikat ke `ch.speed01`
- **Generative Ambient Music** — sistem layer berbasis `OscillatorNode`:
  - *Base drone*: dua oscillator sedikit detuned, frekuensi bergeser pelan
  - *Harmonic layer*: overtone yang muncul saat aktivitas tinggi (spell aktif, surfing)
  - *Sparse accent*: percussive transient sesekali saat kondisi calming (berdiri diam)
  - Seluruh musik evolve secara real-time berdasarkan state game — tidak pernah loop identik

**Acceptance Criteria:**
- Audio tidak pernah abrupt / click / popping (semua menggunakan `linearRampToValueAtTime`)
- Wind swell terasa natural mengikuti kecepatan
- Musik tidak pernah terdengar repetitif dalam 10 menit bermain
- Volume kontrol per-layer (Music, SFX, Wind) tersedia di overlay

#### F-04: Movement Polish
Kelanjutan dari perbaikan kaki yang sudah ada:
- **Landing dust** — partikel salju kecil saat karakter mendarat dari lompatan
- **Sprint chromatic aberration** — efek blur kecil di tepi layar saat sprint penuh
- **High-speed footstep spray** — snow dust per langkah saat berlari

**Acceptance Criteria:**
- Semua feedback proporsional (tidak berlebihan)
- Tidak ada artifact visual saat transisi kecepatan

#### F-05: Game HUD (Minimal)
UI game pengganti overlay debug:
- **Kiri bawah:** Milestone yang baru saja dicapai (fade in/out, tidak persisten)
- **Tengah atas (sangat kecil):** Notifikasi area untuk milestone complete
- **Kontrol hint** hanya di 10 detik pertama, lalu fade out permanen
- Semua HUD game bisa toggle dengan `H`

**Acceptance Criteria:**
- Tidak ada elemen UI permanen yang mengganggu pemandangan
- Toggle H menyembunyikan semua UI game (bukan overlay debug)

---

### 6.2 SHOULD HAVE (v1.1)

#### F-06: Night Mode (Milestone Reward)
Unlock saat milestone Exploration dicapai. Toggle antara Day / Night dengan tombol `N`:
- Sky bake ulang untuk kondisi bintang dan bulan
- Snow glint berubah menjadi efek bioluminescent dari cahaya spell
- Musik berganti ke mood lebih gelap dan sparse

#### F-07: Wind Events (World Alive)
Sistem angin dinamis yang membuat dunia terasa hidup:
- Interval acak 90–240 detik, angin kuat selama 8–15 detik
- Partikel drift visual terangkat dari permukaan
- Jejak lama tertutup lebih cepat sementara angin bertiup
- Karakter lean sedikit lebih ke depan
- Audio wind menguat secara natural

#### F-08: Spell Combo System
Kombinasi spell yang ditembak berurutan cepat menghasilkan efek unik:
- **Sweep → Vortex** (<2 detik): "Blizzard" — salju terangkat lebih besar, area lebih luas
- **Bloom → Crystallize** (<2 detik): "Frozen Geyser" — kristal membeku di bibir kawah Bloom

#### F-09: Snapshot Mode (Milestone Reward)
Unlock saat milestone Artist dicapai. Saat Contemplate Mode aktif, tekan `P` untuk:
- Ambil screenshot overhead orthographic seluruh terrain
- Download sebagai PNG (nama file: `snowflow-[timestamp].png`)
- Gambar adalah "lukisan" deformasi yang dibuat pemain

---

### 6.3 NICE TO HAVE (v2.0)

#### F-10: Ghost Trail
Simpan satu rekaman aktivitas terbaik pemain. Di sesi berikutnya, ghost transparan bermain ulang di latar belakang — bukan untuk kompetisi, tapi sebagai "partner diam" yang menyaksikan karya baru.

#### F-11: Procedural World Seeds
Setiap kali halaman di-refresh dengan parameter `?seed=XXXX`, terrain berbeda di-generate. Pemain bisa share URL untuk mengundang orang lain ke "canvas yang sama".

#### F-12: Cinematic Camera Mode
Mode kamera bebas tanpa karakter (tekan `V`), memungkinkan pemain merekam atau memotret hasil karya mereka dari sudut favorit.

#### F-13: Terrain Memory
Deformasi terrain tersimpan di `localStorage`. Saat pemain kembali, jejak sebelumnya masih ada — dunia mengingat semua yang pernah dilakukan.

---

### 6.4 Environment & World Building (New)

Untuk memecah kekosongan dunia salju tanpa mengorbankan isolasi zen dan performa, tambahkan elemen lingkungan berikut (semua *procedural*):

#### F-14: Sparse Procedural Pines
- Pohon pinus yang di-generate secara algoritmik (kerucut bertumpuk berlapis salju).
- **Kepadatan:** Sangat jarang (sparse), seperti pohon di ekosistem tundra asli. Tidak membentuk hutan lebat, jarak antar pohon cukup jauh.
- Memberikan referensi skala dan rintangan fisik (*obstacle*) yang menyenangkan untuk dihindari saat *surf*.
- Di-render menggunakan *instancing* (1 draw call).

#### F-15: Abstract Ruins
- Pilar batu kuno atau lengkungan monolit geometris sederhana yang menyembul dari balik salju.
- Berfungsi sebagai *landmark* atau titik tujuan eksplorasi yang menggugah rasa penasaran.

#### F-16: Weather Events (Dynamic Snowfall)
- Sistem cuaca dinamis, bukan sekadar angin. Salju turun secara acak dengan durasi masuk akal (layaknya cuaca nyata).
- **Efek:** Saat salju turun, pencahayaan menjadi *diffuse* (lebih mendung/overcast), jarak pandang sedikit berkurang, dan jejak di tanah tertutup sedikit lebih cepat.
- Kembali ke cuaca cerah/normal setelah beberapa waktu.
- Diimplementasikan menggunakan *GPU particle system* atau ekstensi dari *SprayField* yang sudah ada.

#### F-17: Frozen Lakes (Genangan Es)
- Area danau berukuran kecil-menengah (tidak raksasa) di lembah terrain.
- Secara visual menggunakan material yang memantulkan langit (ice reflection/smoothness). Kualitas refleksi dapat diatur di *Settings* untuk menjaga performa.
- **Fisika:** Saat karakter menginjak permukaan es, traksi berkurang drastis (licin), radius putar melebar, dan inersia meningkat.

---

### 6.5 Advanced Visual Effects (Procedural Aesthetics)

Efek grafis prosedural tambahan untuk memperkaya keindahan atmosfer dunia tanpa mengorbankan performa target secara signifikan:

#### F-18: Aurora Borealis & Dynamic Alpenglow
- **Aurora Borealis:** Garis cahaya menari di langit malam (Night Mode) menggunakan formula matematika gelombang sinus dan noise 2D pada shader kubah langit.
- **Alpenglow (Golden Hour):** Transisi pencahayaan dinamis di mana puncak bukit memantulkan warna oranye/pink hangat sementara lembah tertutup bayangan biru dingin. Dihitung menggunakan *dot product* sudut matahari terhadap kemiringan normal terrain.

#### F-19: Frost Vignette & Lens Glare
- **Frost Vignette:** Kristal es tipis transparan tumbuh di tepi layar saat cuaca memburuk (Weather Events) menggunakan post-process shader berbasis *procedural Voronoi noise*.
- **Lens Glare:** Efek pendaran lingkaran lensa kameranya (*halo*) saat spell dengan intensitas cahaya tinggi (seperti *Bloom*) dieksekusi.

#### F-20: Wind Veins (Alur Angin)
- Visualisasi garis angin meliuk-liuk tipis di atas salju menggunakan *Curl Noise* (matematika aliran fluida) untuk memandu estetika arah tiupan angin.

#### F-21: Bioluminescent Moss
- Pola lumut menyala redup secara organik di bebatuan (*rock outcrops*) saat malam hari menggunakan formula *Reaction-Diffusion* pada fragment shader material batu.

#### F-22: Caustic Snow (Cloud Shadows) - *Category 1 / High Priority*
- Proyeksi bayangan awan halus yang bergerak lambat melintasi medan salju menggunakan fungsi *simplex noise* 2D di shader tanah (tanpa geometri awan asli).

#### F-23: Prismatic Sparkle Field - *Category 1 / High Priority*
- Kilauan salju dinamis yang membiaskan warna-warni pelangi (chromatic refraction) pada sudut matahari tertentu (seperti golden hour). Dihitung dengan menggeser koordinat warna R, G, B secara terpisah di fungsi glint shader tanah.

#### F-24: Star Snow (Bioluminescent Tracks) - *Category 1 / High Priority*
- Jejak deformasi baru (jejak kaki/surf) yang memancarkan pendaran biru pucat redup sesaat di malam hari (Night Mode) sebelum meredup seiring peluruhan buffer deformasi.

#### F-25: Snow Sublimation Mist - *Category 2*
- Partikel uap tipis transparan yang menguap perlahan dari jejak deformasi segar di bawah sinar matahari langsung pada sudut rendah (pagi/sore). 

---

### 6.6 Performance Mitigations for Visuals
Untuk memastikan visual di atas tidak menurunkan performa di bawah 60 FPS pada GPU menengah:
1. **Conditional Activation:** Efek berat hanya aktif di kondisi tertentu (Frost hanya saat badai, Aurora/Star Snow hanya saat malam).
2. **Procedural Bake-on-Load:** Pola Frost Vignette di-bake sekali saat loading screen ke texture buffer kecil daripada dihitung real-time setiap frame.
3. **Quality Toggles:** Menyediakan slider/toggle di Settings panel untuk kualitas refleksi es dan tingkat kerapatan Wind Veins.
4. **Mist Rate Limiting:** Partikel uap sublimasi menggunakan pooling yang dibatasi jumlah emisi maksimumnya agar tidak terjadi bottleneck *fill-rate overdraw* saat pemain berselancar cepat.

---

## 7. Technical Requirements

### 7.1 Performance Targets

| Metrik | Target |
|---|---|
| GPU frame time | < 8ms @ 1080p |
| CPU frame time | < 4ms total |
| Draw calls | < 25 |
| Memory (RAM) | < 512MB |
| VRAM | < 512MB |
| Target FPS | 60fps stabil |

### 7.2 Audio Engine
Menggunakan **Web Audio API** (native, zero dependency):
- `AudioContext` dengan gain nodes per layer (wind, music, SFX)
- Ambient musik generatif: `OscillatorNode` + `ConvolverNode` + `BiquadFilterNode`
- Footstep SFX: impulse buffer pendek, procedurally generated per step
- Tidak ada file audio — sesuai filosofi "zero assets"

### 7.3 Persistence (localStorage)
```javascript
{
  milestones: {
    completed: ["exploration_q1", "surf_speed_12", ...],
    inProgress: { "artist_30pct": 0.18, ... }
  },
  fieldScore: {
    lifetime: { coverage: 0.24, variety: 5, artistry: 0.71, mastery: 0.40 }
  },
  unlocks: ["night_mode", "snapshot_mode"],
  settings: { volume: 0.8, ... }
}
```

### 7.4 Constraints
- **Zero backend** — semua client-side, tidak ada server
- **Zero new assets** — semua prosedural, termasuk audio (Web Audio API generatif)
- **Zero extra dependencies** — hanya Babylon.js + Vite yang sudah ada
- **Contemplate Mode** tidak boleh membekukan frame di bawah 30fps selama transisi
- **Canvas Reset** harus menghapus deformasi buffer dan me-reinisialisasi `DeformationField` tanpa full page reload

---

## 8. Design Principles

### 8.1 Filosofi Gameplay
1. **"No pressure, pure pleasure"** — tidak ada timer, tidak ada lives, tidak ada game over
2. **"Discover, don't be told"** — milestone ditemukan organik, tapi list tersedia bagi yang ingin tahu
3. **"The beauty is fleeting (Keindahan yang Fana)"** — jejak perlahan memudar disapu angin dan waktu. Pemain didorong untuk mengabadikan momen (Contemplate/Snapshot) sebelum ia hilang.
4. **"Less UI, more world"** — info kritis (controls, milestone) hanya ada di overlay, tidak di HUD
5. **"Satisfying by default"** — setiap aksi terasa good bahkan tanpa tujuan eksternal
6. **"Sound from nothing"** — musik dan SFX sepenuhnya prosedural, terasa hidup dan tidak pernah mengulang

### 8.2 Game Feel Pillars
- **Weight** — karakter punya massa, inersia, dan momentum nyata
- **Impact** — spell dan gerakan meninggalkan jejak yang terlihat dan permanen
- **Flow** — transisi Walk → Surf → Spell terasa seamless dan memuaskan
- **Wonder** — ada momen "wow" yang datang sendiri (wind event, lighting angle, crystal reflections)
- **Freedom** — tidak ada yang memaksa pemain melakukan apapun

---

## 9. User Journey (First Play Experience)

```mermaid
flowchart TD
    A[Loading screen atmosferik] --> B[Fade in ke padang salju kosong]
    B --> C[Kontrol hint muncul 10 detik lalu hilang]
    C --> D{Pemain bebas eksplorasi}
    D --> E[Coba berjalan / sprint / jump]
    D --> F[Coba surf RMB]
    D --> G[Coba spell 1–5]
    E --> I{Milestone terbuka?}
    F --> I
    G --> I
    I -->|Ya| J[Notifikasi subtle di edge layar]
    J --> K{Pemain penasaran}
    K -->|Buka Overlay| L[Lihat Milestone List + progress]
    K -->|Tekan C| M[Contemplate Mode]
    M --> N[Cinematic overhead + Field Score angka + opsi Reset Canvas]
    N -->|Lanjut bermain| D
    N -->|Reset Canvas| O[Terrain kembali pristine]
    O --> D
    L --> D
```

---

## 10. Design Decisions (Locked)

Semua keputusan desain utama telah dikonfirmasi:

| # | Pertanyaan | Keputusan |
|---|---|---|
| 1 | Milestone visibility | **Tampilkan daftar milestone** di panel overlay — pemain bisa lihat kapan pun |
| 2 | Contemplate hint | **Dokumentasikan di Controls panel** — tidak ada hint mid-gameplay |
| 3 | Field Score display | **Angka konkret** (0–100 per kategori, dengan breakdown) |
| 4 | Music approach | **Fully generative via Web Audio API** — teknik Generative/Procedural Audio |
| 5 | Terrain reset | **Pemain bisa reset** kanvas kapan pun dari Contemplate Mode |

---

## 11. Milestones & Prioritas Implementasi

### Phase 1 — "Playable & Purposeful" (2–3 minggu)
- [ ] Milestone System (5 milestone dasar) + Milestone List Panel di overlay
- [ ] Contemplate Mode (cinematic overhead + Field Score angka + Reset Canvas)
- [ ] Game HUD minimal (notifikasi area, control hints 10 detik)
- [ ] Controls panel di overlay (dokumentasikan tombol C, dll)
- [ ] Wind ambience audio — procedural (Web Audio API)
- [ ] Persistence via localStorage (milestones, unlocks)

### Phase 2 — "Satisfying & Alive" (2–3 minggu)
- [ ] Footstep + spell + surf audio (semua procedural)
- [ ] Generative ambient music (drone + harmonic layer + sparse accent)
- [ ] Milestone pool expansion (15+ milestones)
- [ ] Landing dust particles
- [ ] Sprint chromatic aberration
- [ ] **Weather Events System (Dynamic Snowfall & Wind)**
- [ ] **Dynamic Alpenglow & Frost Vignette (Post-process)**
- [ ] **Caustic Snow (F-22) & Prismatic Sparkle Field (F-23)**
- [ ] **Star Snow (F-24 - Night Mode Integration)**
- [ ] Volume control per-layer di overlay

### Phase 3 — "Beautiful & Rewarding" (2–3 minggu)
- [ ] **Environment: Sparse Procedural Pines & Abstract Ruins**
- [ ] **Aurora Borealis & Wind Veins (Atmosphere)**
- [ ] **Snow Sublimation Mist (F-25)**
- [ ] Night Mode (milestone reward — unlock via Exploration)
- [ ] Spell Combo System (Sweep→Vortex, Bloom→Crystallize)
- [ ] Snapshot Mode / download overhead PNG (milestone reward — unlock via Artist)
- [ ] Milestone unlock animation improvements

### Phase 4 — "Shareable & Memorable" (2 minggu)
- [ ] **Environment: Frozen Lakes (Material & Physics adjustment)**
- [ ] **Bioluminescent Moss on rocks**
- [ ] World Seeds via URL parameter (`?seed=XXXX`)
- [ ] Ghost Trail
- [ ] Cinematic Camera Mode (tombol `V`)

---

*PRD ini adalah dokumen hidup. Prioritas bisa berubah berdasarkan playtest dan feedback.*
