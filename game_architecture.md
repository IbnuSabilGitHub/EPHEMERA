# Dokumentasi Arsitektur Proyek: Snowflow Demo
> **Real-time Procedural Snow, Action Mage Engine & Progression Sandbox (Babylon.js / WebGPU / WGSL)**

Dokumen ini menyajikan gambaran lengkap mengenai arsitektur teknis, aliran data per frame, serta subsistem yang membangun game **Snowflow Demo**. Proyek ini dikembangkan lebih lanjut berdasarkan repositori *baseline* open-source teknologi rendering salju WebGPU, yang kemudian diperluas menjadi prototipe engine game aksi bertema *Action Mage* dengan **Zero-Asset Architecture** (seluruh geometri 3D, animasi, audio sintesis, simulasi deformasi, dan efek visual dihasilkan secara prosedural murni tanpa aset eksternal).

---

## 1. Filosofi Desain & Prinsip Utama

1. **Zero External 3D/Audio Assets**: Tidak ada file `.gltf`, `.obj`, `.png`, atau `.mp3`. Seluruh geometri di-loft secara matematis, animasi diselesaikan dengan Inverse Kinematics (IK) & simulasi fisika partikel, dan seluruh audio disintesis secara *real-time* via Web Audio API.
2. **WebGPU First Pipeline**: Menggunakan WebGPU dan WGSL custom shaders untuk kalkulasi pencahayaan fisik (*PBR*), deformasi salju real-time dengan *anisotropic infill*, partikel GPU, dan *post-processing* terintegrasi.
3. **Zero-Allocation Render Loop**: Mencegah *Garbage Collection spikes* dengan mengalokasikan flat array (`Float32Array`), static buffers, dan `RawTexture` di awal (*boot/warm-up phase*). Tidak ada alokasi memori dinamis di dalam render loop per frame.
4. **Modularity & Clean Architecture**: Pemisahan tanggung jawab yang jelas antar domain (Core, Character, Spells, Terrain, Render, VFX, Audio, UI, Shaders) dengan barrel exports dan dokumentasi standar `@module`.

---

## 2. Diagram Arsitektur Sistem

```mermaid
graph TD
    MAIN["main.js<br/>(Boot & Render Loop Orchestrator)"] --> CORE["Core Engine & State"]
    MAIN --> CHAR["Character & Locomotion"]
    MAIN --> SPELL["Spell & Light Pool"]
    MAIN --> TERRAIN["Terrain & GPU Snow Sim"]
    MAIN --> RENDER["Render & Post-Chain"]
    MAIN --> VFX["VFX & Wake Systems"]
    MAIN --> AUDIO["Procedural Audio Engine"]
    MAIN --> UI["UI, HUD & Menus"]

    subgraph CORE ["Core System (src/core/)"]
        C1[gameState.js - State Machine]
        C2[input.js - Keyboard/Mouse Map]
        C3[camera.js - Spring-Damper Rig]
        C4[settings.js - Live Engine Config]
        C5[progress.js - LocalStorage Persistence]
        C6[milestoneTracker.js - Milestones]
        C7[hitStop.js - Freeze-Frame Juicy Feel]
        C8[mathUtils.js - Unified Math]
        C9[perf.js - Ring Buffer Profiler]
        C10[loading.js / gpuUtil.js - Shader Warmup]
    end

    subgraph CHAR ["Character System (src/character/)"]
        CH1[build.js - Procedural Mesh]
        CH2[figure.js - Skeleton & IK Foot-Planting]
        CH3[cloth.js - Verlet Cloth Garment Sim]
        CH4[controller.js - Walk & Surf Physics]
        CH5[snowContact.js - Terrain Splat Brushes]
        CH6[character.js - GPU Bone/Cloth Upload]
    end

    subgraph SPELL ["Spell System (src/spells/)"]
        S1[spellSystem.js - Dispatcher & Poses]
        S2["7 Action Spells (Sweep, Glacial Shards, Bloom, Crystallize, Vortex, Ribbon, Ice Spikes)"]
        S3[waterBody.js - Shared Bent-Water Mesh]
        S4[crystals.js - Ice Prism Field]
        S5[spellLights.js - Dynamic Light Pool]
    end

    subgraph TERRAIN ["Terrain & Simulation (src/terrain/)"]
        T1[terrain.js - Clipmap Grid Mesh]
        T2[deformation.js - GPU Snow Buffer & Infill]
        T3[heightfield.js - Baked Macro Height]
        T4[surfaceState.js - Surface Classifier]
    end

    subgraph RENDER ["Render Pipeline (src/render/ & src/post/)"]
        R1[shadows.js - 3-Cascade CSM + PCSS]
        R2[sky.js - Nishita Atmosphere LUT]
        R3[depthPass.js - Linear Depth & Specular Mask]
        R4[postChain.js - TAA, SSR, Bloom, DOF, AgX]
    end

    subgraph VFX ["VFX Systems (src/vfx/)"]
        V1[particles.js - Snow Spray & Mist]
        V2[surfWake.js - Swept Wave Mesh]
        V3[auroraSilk.js - Dynamic Aurora Lights]
    end

    subgraph AUDIO ["Procedural Audio (src/audio/)"]
        A1[audioUtils.js - Spatial Panners & Noise]
        A2[ambient.js - Wind & Snowfield Soundscape]
        A3[footstep.js - Snow Crunch Synth]
        A4[surf.js - Board Carve & Slide Audio]
        A5[spells.js & spells/ - 7 Spell Audio Synths]
        A6[audioBridge.js - 3D Panner Router]
    end

    subgraph UI ["UI & Menus (src/ui/)"]
        U1[menuSystem.js - Main Menu & Pause Modal]
        U2[overlay.js - Debug & Performance Profiler]
        U3[hints.js - HUD Controls Hint]
        U4[milestoneNotif.js - Milestone Toasts]
        U5["components/ (Settings, Customization, Skill Tree)"]
        U6["elements/ (Button, Slider, Toggle, dom)"]
    end
```

---

## 3. Rincian Subsistem Inti

### 3.1 Core System & State Machine (`src/core/`)
* **[`main.js`](file:///c:/Users/ibnu/Coding/Procedural/snowflow_demo/src/main.js)**: Entry point aplikasi. Mengelola urutan *boot* (deteksi WebGPU -> inisialisasi Babylon Scene -> *pipeline warmup* -> transisi ke menu utama) serta mengeksekusi *render loop* bebas alokasi memori.
* **[`gameState.js`](file:///c:/Users/ibnu/Coding/Procedural/snowflow_demo/src/core/gameState.js)**: Mesin status terpusat dengan 4 state: `LOADING`, `MAIN_MENU`, `PLAYING`, dan `PAUSED`.
* **[`hitStop.js`](file:///c:/Users/ibnu/Coding/Procedural/snowflow_demo/src/core/hitStop.js)**: Mengelola *freeze-frame* mikro (30–120 ms) untuk memberikan sensasi benturan *game feel* yang tajam saat mendarat keras di atas es atau benturan sihir.
* **[`mathUtils.js`](file:///c:/Users/ibnu/Coding/Procedural/snowflow_demo/src/core/mathUtils.js)**: Fungsi matematika esensial yang dibagi antar modul, seperti interpolasi eksponensial `expDamp()`.
* **[`progress.js`](file:///c:/Users/ibnu/Coding/Procedural/snowflow_demo/src/core/progress.js)** & **[`milestoneTracker.js`](file:///c:/Users/ibnu/Coding/Procedural/snowflow_demo/src/core/milestoneTracker.js)**: Sistem pelacakan pencapaian (jarak surf, waktu melayang di udara, penggunaan spell) dan penyimpanan lokal (*LocalStorage*) untuk preferensi volume, skin, dan unlock tree.
* **[`camera.js`](file:///c:/Users/ibnu/Coding/Procedural/snowflow_demo/src/core/camera.js)**: Kamera orbit pegas (*spring-damper rig*) yang menghaluskan rotasi mouse, zoom, getaran benturan (*screen shake*), dan transisi auto-orbit di Main Menu.

### 3.2 Character & Locomotion System (`src/character/`)
* **[`build.js`](file:///c:/Users/ibnu/Coding/Procedural/snowflow_demo/src/character/build.js)**: Membangun geometri karakter 100% secara prosedural (*body*, *cloth*, dan *shell fur*) dari tabel koordinat *bind pose*.
* **[`figure.js`](file:///c:/Users/ibnu/Coding/Procedural/snowflow_demo/src/character/figure.js)**: Mengontrol skeleton 18 tulang. Menggunakan **2-Bone Inverse Kinematics (IK)** dengan mekanisme **Foot Planting Lock** — posisi kaki dikunci saat menyentuh salju sehingga karakter melangkah secara natural tanpa geser (*sliding*).
* **[`cloth.js`](file:///c:/Users/ibnu/Coding/Procedural/snowflow_demo/src/character/cloth.js)**: Simulasi fisika jubah Verlet pada grid partikel kasar (24×14) yang dihaluskan secara real-time melalui rekonstruksi *Catmull-Rom* pada Vertex Shader.
* **[`controller.js`](file:///c:/Users/ibnu/Coding/Procedural/snowflow_demo/src/character/controller.js)**: Kinematika pergerakan ganda: mode **WALK** (responsif, camera-relative) dan mode **SURF** (momentum inersia, dorongan gravitasi lereng, *carving drift*, dan *hockey-stop*).
* **[`snowContact.js`](file:///c:/Users/ibnu/Coding/Procedural/snowflow_demo/src/character/snowContact.js)**: Menerjemahkan kontak langkah kaki dan jubah menjadi kuas deformasi pada permukaan salju.
* **[`character.js`](file:///c:/Users/ibnu/Coding/Procedural/snowflow_demo/src/character/character.js)**: Mengemas seluruh matriks tulang dan simpul kain ke dalam sebuah *Data Texture* kecil yang diunggah ke GPU satu kali per frame.

### 3.3 Action Spell System (`src/spells/`)
* **[`spellSystem.js`](file:///c:/Users/ibnu/Coding/Procedural/snowflow_demo/src/spells/spellSystem.js)**: *Dispatcher* pusat sihir. Mengatur giliran *update*, pelacakan posisi tangan, pelepasan partikel, dan pendaftaran cahaya dinamis.
* **7 Action Spells**:
  1. [`sweep.js`](file:///c:/Users/ibnu/Coding/Procedural/snowflow_demo/src/spells/sweep.js): Tebasan bulan sabit es yang membajak saluran salju dan melempar gundukan tanggul (*berms*).
  2. [`glacialShards.js`](file:///c:/Users/ibnu/Coding/Procedural/snowflow_demo/src/spells/glacialShards.js): Menghasilkan 3 proyektil kristal es yang mengorbit karakter dan dapat ditembakkan dengan kecepatan tinggi.
  3. [`bloom.js`](file:///c:/Users/ibnu/Coding/Procedural/snowflow_demo/src/spells/bloom.js): Letusan kristal radial yang membekukan area lingkaran dan meninggalkan kawah berselimut es.
  4. [`crystallize.js`](file:///c:/Users/ibnu/Coding/Procedural/snowflow_demo/src/spells/crystallize.js): Menumbuhkan formasi prisma kristal es heksagonal permanen dari dalam tanah.
  5. [`vortex.js`](file:///c:/Users/ibnu/Coding/Procedural/snowflow_demo/src/spells/vortex.js): Pusaran spiral air dan salju vertikal yang mengangkat massa salju ke udara.
  6. [`ribbon.js`](file:///c:/Users/ibnu/Coding/Procedural/snowflow_demo/src/spells/ribbon.js): Aliran pita air kontinu yang melacak gerakan mouse/tangan dan dapat dilempar untuk menghasilkan percikan air.
  7. [`iceSpikes.js`](file:///c:/Users/ibnu/Coding/Procedural/snowflow_demo/src/spells/iceSpikes.js): Gelombang pasak es tajam merambat yang menyembur dari bawah salju (*Glacial Crest*).
* **[`waterBody.js`](file:///c:/Users/ibnu/Coding/Procedural/snowflow_demo/src/spells/waterBody.js)**: Satu mesh & material gabungan untuk seluruh proyektil air/es, meniadakan pergantian *draw call* yang tidak perlu.
* **[`crystals.js`](file:///c:/Users/ibnu/Coding/Procedural/snowflow_demo/src/spells/crystals.js)**: Pool 96 prisma kristal es yang dikendalikan oleh *GPU data upload*.
* **[`spellLights.js`](file:///c:/Users/ibnu/Coding/Procedural/snowflow_demo/src/spells/spellLights.js)**: Pool 4 titik cahaya dinamis yang menerangi salju, jubah, dan partikel secara konsisten.

### 3.4 Real-time Snow Terrain & GPU Simulation (`src/terrain/`)
* **[`clipmapMesh.js`](file:///c:/Users/ibnu/Coding/Procedural/snowflow_demo/src/terrain/clipmapMesh.js)** & **[`terrain.js`](file:///c:/Users/ibnu/Coding/Procedural/snowflow_demo/src/terrain/terrain.js)**: Geometri *Nested-Ring Clipmap* (8 ring, ~870 m radius) dalam **satu static mesh & satu draw call**. Pergeseran dunia dan *CDLOD morphing* dihitung di Vertex Shader.
* **[`deformation.js`](file:///c:/Users/ibnu/Coding/Procedural/snowflow_demo/src/terrain/deformation.js)**: Buffer keadaan salju persisten (2048² RGBA16F). Menggunakan pemetaan toroidal untuk merekam kedalaman injakan, massa salju terlempar, kompresi, dan es. Simulasi peluluhan dan *anisotropic wind infill* dieksekusi dalam satu *full-screen pass*.
* **[`heightfield.js`](file:///c:/Users/ibnu/Coding/Procedural/snowflow_demo/src/terrain/heightfield.js)**: Ketinggian makro prosedural (4096² RG32F) dengan derivatif analitik yang disinkronkan ke CPU untuk kalkulasi *grounding* akurat.
* **[`surfaceState.js`](file:///c:/Users/ibnu/Coding/Procedural/snowflow_demo/src/terrain/surfaceState.js)**: Klasifikasi permukaan kontinu (faktor salju vs. es) untuk mengondisikan fisika luncuran dan visual gesekan.

### 3.5 WebGPU Shaders & Rendering Pipeline (`src/shaders/`, `src/render/`, `src/post/`)
* **Custom WGSL Shaders**:
  * `snow.fragment.wgsl`: Shading salju dengan *sparkle/glint* multi-skala, *subsurface scattering* (SSS), GGX specular, dan triplanar texturing.
  * `crystal.fragment.wgsl`: Pembiasan es transparan (*refraction/chromatic dispersion*) berbasis simulasi pantulan atmosfer.
  * `deformSim.fragment.wgsl`: Komputasi fisika relaksasi dan deformasi salju.
  * `auroraSilk.fragment.wgsl`: Efek pita aurora bergelombang dengan noise prosedural.
* **[`shadows.js`](file:///c:/Users/ibnu/Coding/Procedural/snowflow_demo/src/render/shadows.js)**: *Cascaded Shadow Maps* 3-tingkat dengan *world-space PCSS* (penumbra halus realistis).
* **[`sky.js`](file:///c:/Users/ibnu/Coding/Procedural/snowflow_demo/src/render/sky.js)**: Model atmosfer langit analitik Nishita terintegrasi dengan pencahayaan berbasis gambar (*IBL*).
* **[`depthPass.js`](file:///c:/Users/ibnu/Coding/Procedural/snowflow_demo/src/render/depthPass.js)** & **[`postChain.js`](file:///c:/Users/ibnu/Coding/Procedural/snowflow_demo/src/post/postChain.js)**: Prepass kedalaman linier yang melayani **TAA** (Temporal Anti-Aliasing dengan Halton jitter), **SSR** (Screen-Space Reflection pada es), **Bloom Multi-Level**, **Volumetric Light Shafts**, **Depth of Field (DOF)**, dan **AgX Tonemapping**.

### 3.6 Procedural Audio Engine (`src/audio/`)
* **[`audioUtils.js`](file:///c:/Users/ibnu/Coding/Procedural/snowflow_demo/src/audio/audioUtils.js)**: Utility Web Audio API untuk pembuatan spatial 3D panners, buffer derau (*white/pink noise*), dan filter impuls konvolusi (*reverb*).
* **[`audioBridge.js`](file:///c:/Users/ibnu/Coding/Procedural/snowflow_demo/src/audio/audioBridge.js)**: Lapisan mediator berkinerja tinggi yang menghubungkan posisi proyektil sihir di render loop dengan 3D spatial audio panners.
* **[`ambient.js`](file:///c:/Users/ibnu/Coding/Procedural/snowflow_demo/src/audio/ambient.js)**: Sintesis lanskap suara angin dingin dinamis yang berevolusi seiring waktu.
* **[`footstep.js`](file:///c:/Users/ibnu/Coding/Procedural/snowflow_demo/src/audio/footstep.js)**: Sintesis suara gemerisik langkah kaki pada salju dan retakan es saat pendaratan.
* **[`surf.js`](file:///c:/Users/ibnu/Coding/Procedural/snowflow_demo/src/audio/surf.js)**: Suara gesekan papan seluncur kontinu, modulasi frekuensi saat *carving*, dan derit tajam saat *hockey-stop*.
* **[`src/audio/spells/`](file:///c:/Users/ibnu/Coding/Procedural/snowflow_demo/src/audio/spells/)**: 7 generator audio independen untuk masing-masing sihir (Sweep, Glacial Shards, Bloom, Crystallize, Vortex, Ribbon, Ice Spikes).

### 3.7 UI & HUD Systems (`src/ui/`)
* **[`menuSystem.js`](file:///c:/Users/ibnu/Coding/Procedural/snowflow_demo/src/ui/menuSystem.js)**: Manajemen transisi menu utama (*Main Menu*), modal jeda (*Pause Menu* - `ESC`), dan pengaturan.
* **[`overlay.js`](file:///c:/Users/ibnu/Coding/Procedural/snowflow_demo/src/ui/overlay.js)**: HUD teknis lengkap (`F1` / `` ` ``) dengan slider parameter grafis real-time, grafik FPS/Frame Time, visualisasi buffer bayangan & deformasi.
* **[`hints.js`](file:///c:/Users/ibnu/Coding/Procedural/snowflow_demo/src/ui/hints.js)**: Petunjuk tombol kontrol minimalis pada awal permainan (dapat dinyalakan/dimatikan dengan tombol `H`).
* **[`milestoneNotif.js`](file:///c:/Users/ibnu/Coding/Procedural/snowflow_demo/src/ui/milestoneNotif.js)**: Sistem notifikasi *toast* saat milestone berhasil diraih.
* **[`src/ui/components/`](file:///c:/Users/ibnu/Coding/Procedural/snowflow_demo/src/ui/components/)** & **[`src/ui/elements/`](file:///c:/Users/ibnu/Coding/Procedural/snowflow_demo/src/ui/elements/)**: Komponen UI modular (Settings Tab, Customization Tab, Skill Tree Tab, Button, Slider, Toggle).

---

## 4. Aliran Data Per Frame (Frame Life Cycle)

Setiap frame pada fungsi render loop [main.js](file:///c:/Users/ibnu/Coding/Procedural/snowflow_demo/src/main.js) menjalankan urutan eksekusi berurutan:

```
1. Input Poll & Time Calculation
   ├── Hitung realDt dan perbarui HitStopTimer (jika sedang freeze frame, dt = 0).
   └── Baca tombol input WASD, sprint, surf, dan spell hotkeys (1-7).

2. Controller & Locomotion Physics
   ├── Hitung kecepatan inersia, rotasi, lereng salju, dan status luncuran (Walk / Surf).
   └── Jalankan IK 2-tulang skeletal rig dengan penguncian foot-planting pada kontak salju.

3. Garment & Cloth Physics Simulation
   └── Hitung pergerakan grid 24x14 jubah berdasarkan inersia tubuh & tabrakan kapsul badan.

4. Milestone & Achievement Tracking
   └── Evaluasi milestone aktif (jarak jelajah, waktu surf, loncatan) dan kirim notifikasi HUD jika tercapai.

5. Dynamic Audio & Spell Dispatch
   ├── Update audio pergerakan (langkah kaki, surf carving).
   ├── Update posisi sihir aktif, pelacakan target tangan, dan kuas deformasi salju.
   ├── Evaluasi freeze-frame mikro saat terjadi benturan sihir.
   └── audioBridge.tickSpellAudio(): Perbarui posisi 3D spatial panner untuk seluruh sihir aktif.

6. GPU Deformation & Simulation Pass
   └── Tulis jejak kaki, jejak wake seluncur, dan dampak sihir ke GPU state buffer (deformSim.fragment.wgsl).

7. Scene Render Passes
   ├── Cascade Shadow Maps (3 level cascade).
   ├── Depth Prepass (linear view depth + specular mask).
   ├── Beauty Geometry Pass (Clipmap terrain, Karakter, Kristal Es, Aurora Silk, Partikel Spray).
   └── Post-Processing Chain (TAA -> Volumetric Shafts -> SSR -> Bloom -> DOF -> AgX Tonemap).

8. UI & Overlay Render
   └── Update indikator performa overlay (FPS, FrameGraph) dan status menu.
```

---

## 5. Rencana Pengembangan Lanjutan (Action Mage Progression)

Struktur modular proyek siap untuk diintegrasikan dengan fitur-fitur baru:

| Rencana Fitur | Lokasi Direktori | Integrasi Arsitektur |
|---|---|---|
| **Enemy AI & Spawner** | `src/enemies/` | Menggunakan skeletal & IK dari `figure.js`, registrasi jejak kaki di `snowContact.js`, dan deteksi tabrakan proyektil sihir. |
| **Mana & Skill Cooldowns** | `src/spells/` | Mengatur konsumsi energi sihir di `spellSystem.js` dan menambahkan *cooldown ring* pada UI HUD. |
| **Gacha & Relic Progression** | `src/progression/` | Menyimpan inventaris di `progress.js`, mengubah parameter spell, dan menambahkan aura kosmetik pada `char.fragment.wgsl`. |
| **Procedural World Encounters** | `src/world/` | Menggunakan *deterministic noise seed* di `terrain.js` untuk menyebar kuil es, batu runik, dan arena pertempuran. |

---
*Dokumentasi ini diperbarui untuk mencerminkan arsitektur terkini dari pengembangan Snowflow Demo.*
