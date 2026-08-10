# Dokumentasi Arsitektur Proyek: Snowflow Demo
> **Real-time Procedural Snow & Action Mage Engine (Babylon.js / WebGPU / WGSL)**

 Dokumen ini menyajikan gambaran lengkap mengenai arsitektur teknis, aliran data per frame, serta subsistem yang membangun game **Snowflow Demo**. Proyek ini dirancang menggunakan filosofi **Zero-Asset Architecture**, di mana seluruh geometri 3D, animasi, deformasi permukaan, efek visual, hingga audio dihasilkan secara prosedural melalui kode JavaScript dan shader WebGPU WGSL.

---

## 1. Filosofi Desain & Prinsip Utama

1. **Zero External 3D/Audio Assets**: Tidak ada file `.gltf`, `.obj`, `.png`, atau `.mp3`. Geometri di-loft secara matematis, animasi diselesaikan dengan IK & fisika, dan audio disintesis via Web Audio API.
2. **WebGPU First Pipeline**: Memanfaatkan kekuatan WebGPU dan WGSL custom shaders untuk kalkulasi pencahayaan fisik (*PBR*), deformasi salju real-time, dan partikel GPU.
3. **Data-Driven & Flat Array Allocation**: Meminimalkan alokasi memori berulang (*Garbage Collection*) dengan memanfaatkan `Float32Array` dan `RawTexture` yang dialokasikan sekali saat inisialisasi.

---

## 2. Diagram Arsitektur Sistem

```mermaid
graph TD
    A[main.js - Game Loop & Controller] --> B[Core System]
    A --> C[Character System]
    A --> D[Spell System]
    A --> E[Terrain & Deformation System]
    A --> F[Render & Post Pipeline]
    A --> G[Procedural Audio Engine]

    subgraph Core System
        B1[input.js - Keyboard/Pointer]
        B2[camera.js - Spring Orbit Rig]
        B3[settings.js - Global Config]
        B4[mat4.js - Math Utilities]
    end

    subgraph Character System
        C1[build.js - Procedural Mesh]
        C2[figure.js - Skeleton & IK Locomotion]
        C3[cloth.js - Spring-Grid Garment Sim]
        C4[controller.js - Kinematic Motion]
        C5[snowContact.js - Foot/Cape Contact]
    end

    subgraph Spell System
        D1[spellSystem.js - Dispatcher]
        D2[7 Action Spells - Shards, Vortex, etc.]
        D3[crystals.js - Ice Prism Field]
        D4[spellLights.js - Dynamic Light Pool]
    end

    subgraph Terrain & GPU Simulation
        E1[terrain.js - Clipmap Grid Mesh]
        E2[deformation.js - GPU Snow Buffer]
        E3[height.js - Procedural Heightmap]
    end

    subgraph Shaders & WebGPU Render
        F1[WGSL Shaders Engine]
        F2[shadows.js - CSM 3 Cascades]
        F3[sky.js - Dynamic Atmosphere LUT]
        F4[Post Processing - Bloom/DOF/Glint]
    end

    subgraph Procedural Audio Engine
        G1[AudioUtils.js - Noise & Reverb]
        G2[spells.js - Spell Audio Synth]
        G3[footstep.js - Snow Crunch Synth]
        G4[ambient.js - Wind Atmosphere]
    end
```

---

## 3. Rincian Sub-sistem Inti

### 3.1 Core System (`src/core/`)
* **[`main.js`](file:///C:/Users/ibnu/Coding/snowflow_demo/src/main.js)**: Titik masuk utama aplikasi yang menginisialisasi Babylon.js Scene, WebGPU Engine, loop pembaruan (*render loop*), serta menghubungkan semua subsistem.
* **[`input.js`](file:///C:/Users/ibnu/Coding/snowflow_demo/src/core/input.js)**: Memproses input keyboard (WASD/Space/Number keys) dan pointer mouse untuk mengendalikan karakter serta kamera.
* **[`camera.js`](file:///C:/Users/ibnu/Coding/snowflow_demo/src/core/camera.js)**: Kamera orbit teredam (*Spring-damped Camera Rig*) yang mengikuti pergerakan karakter dengan transisi mulus.
* **[`mat4.js`](file:///C:/Users/ibnu/Coding/snowflow_demo/src/core/mat4.js)**: Operasi matriks 4x4 berkecepatan tinggi untuk perhitungan *bind-pose* dan transformasi *Inverse Kinematics (IK)*.

### 3.2 Character & Locomotion System (`src/character/`)
* **[`build.js`](file:///C:/Users/ibnu/Coding/snowflow_demo/src/character/build.js)**: Membangun geometri karakter secara prosedural tanpa file 3D. Menghasilkan 3 mesh terpisah (*Body*, *Cloth*, dan *Fur*) menggunakan teknik *lofted tubes*, *swept rings*, dan kurva *Bézier*.
* **[`figure.js`](file:///C:/Users/ibnu/Coding/snowflow_demo/src/character/figure.js)**: Mengatur skeletal rig (18 tulang). Pergerakan kaki menggunakan solusi **Inverse Kinematics (IK)** 2-tulang dengan fitur **Foot Planting Lock** (posisi kaki ditahan di tanah tanpa tergelincir).
* **[`cloth.js`](file:///C:/Users/ibnu/Coding/snowflow_demo/src/character/cloth.js)**: Simulasi fisika jubah berbasis 24x14 *spring grid*, dihaluskan dengan kurva *Catmull-Rom* pada Vertex Shader.
* **[`controller.js`](file:///C:/Users/ibnu/Coding/snowflow_demo/src/character/controller.js)**: Mengontrol pergerakan akselerasi, inersia, belokan, dan dorongan karakter.

### 3.3 Action Spell System (`src/spells/`)
* **[`spellSystem.js`](file:///C:/Users/ibnu/Coding/snowflow_demo/src/spells/spellSystem.js)**: Pengatur utama (*dispatcher*) untuk 7 sihir aktif. Mengelola giliran *update*, pelacakan tangan karakter, pencahayaan sihir, dan penulisan deformasi ke salju.
* **7 Action Spells**:
  1. `sweep.js`: Tebasan pita es berbasis lintasan pergerakan tangan.
  2. `glacialShards.js`: Serangan pecahan es meluncur ke depan.
  3. `bloom.js`: Ledakan pendaran es melingkar.
  4. `crystallize.js`: Menumbuhkan bidang kristal es heksagonal dari tanah.
  5. `vortex.js`: Pusaran angin dan es berputar.
  6. `ribbon.js`: Pita sihir dinamis yang melingkupi karakter.
  7. `iceSpikes.js`: Pasak es tajam yang mencuat dari dalam salju.
* **[`crystals.js`](file:///C:/Users/ibnu/Coding/snowflow_demo/src/spells/crystals.js)**: Pool 96 prisma kristal es heksagonal yang dikontrol pertumbuhannya via data GPU Texture (`RawTexture`).

### 3.4 Real-time Snow Terrain & Deformation (`src/terrain/`)
* **[`terrain.js`](file:///C:/Users/ibnu/Coding/snowflow_demo/src/terrain/terrain.js)**: Grid terrain berbasis *Clipmap Mesh* yang mengikuti posisi pergerakan kamera.
* **[`deformation.js`](file:///C:/Users/ibnu/Coding/snowflow_demo/src/terrain/deformation.js)**: Buffer simulasi GPU (*Compute Shader / Displacement Map*) yang merekam jejak kaki karakter, kontak jubah, dan hantaman spell sihir sehingga salju benar-benar penyok dan meluluh secara dinamis.

### 3.5 Shaders & Rendering Pipeline (`src/shaders/` & `src/render/`)
* **Custom WGSL Shaders**: Semua efek material ditulis dalam WGSL (WebGPU Shader Language):
  * `snow.fragment.wgsl`: Rendering salju dengan efek *sparkle*, *subsurface scattering*, dan *height displacement*.
  * `crystal.fragment.wgsl`: Pembiasan es transparan (*refraction/IOR*), kilauan *glint*, dan bayangan es.
  * `deformSim.fragment.wgsl`: Simulasi pemulihan dan deformasi fisik salju.
* **[`shadows.js`](file:///C:/Users/ibnu/Coding/snowflow_demo/src/render/shadows.js)**: *Cascaded Shadow Maps (CSM)* 3-cascade untuk menghasil bayangan matahari yang tajam.
* **[`sky.js`](file:///C:/Users/ibnu/Coding/snowflow_demo/src/render/sky.js)**: Pemodelan atmosfer langit dinamis dan kalkulasi *radiance/irradiance*.

### 3.6 Procedural Audio Engine (`src/audio/`)
* **[`AudioUtils.js`](file:///C:/Users/ibnu/Coding/snowflow_demo/src/audio/AudioUtils.js)**: Utility sintesis Web Audio API (noise generator, impulse response buffer).
* **[`footstep.js`](file:///C:/Users/ibnu/Coding/snowflow_demo/src/audio/footstep.js)**: Sintesis efek suara gemerisik langkah kaki di salju berdasarkan event *foot plant*.
* **[`spells.js`](file:///C:/Users/ibnu/Coding/snowflow_demo/src/audio/spells.js)**: Sintesis suara untuk 7 sihir menggunakan kombinasi osilator dan filter frekuensi.

---

## 4. Aliran Data Per Frame (Frame Life Cycle)

Setiap frame pada fungsi render loop menjalankan urutan eksekusi secara ketat:

```
1. Clear Spell Light Pool & Input Poll
   └── Bersihkan titik cahaya sihir frame sebelumnya.
   
2. Controller & Procedural Locomotion Update
   └── Update posisi karakter, jalankan Inverse Kinematics (IK), dan kunci foot-planting.
   
3. Cloth & Garment Physics Simulation
   └── Hitung pergerakan grid 24x14 jubah berdasarkan inersia tubuh.
   
4. Spell System Dispatch
   └── Update sihir aktif, posisi tangan, dan emit titik cahaya sihir.
   
5. Snow Deformation GPU Pass
   └── Tulis koordinat jejak kaki & dampak sihir ke dalam GPU simulation buffer.
   
6. Babylon.js Scene Render Pass
   └── Render Shadow Cascades -> Depth Prepass -> Main Geometry (Snow/Char/Crystals) -> Post Processing (Bloom/DOF).
   
7. Procedural Audio Triggering
   └── Mainkan efek suara langkah / sihir berdasarkan event pergerakan frame.
```

---

## 5. Panduan Pengembangan Masa Depan (Rencana Game Action Mage)

Untuk merealisasikan rencana game Anda (Musuh, Progression, Gacha, dan World Procedural), berikut adalah panduan penambahan modul baru:

| Modul Baru | Tempat Penyimpanan | Hubungan dengan Arsitektur Saat Ini |
|---|---|---|
| **Enemy Bot AI** | `src/enemies/` | Memanfaatkan `figure.js` untuk geometri/IK bot dan `snowContact.js` untuk jejak kaki bot. |
| **Progression & Stats** | `src/progression/` | Mengatur XP dari pembunuhan musuh dan memodifikasi parameter di `spellSystem.js`. |
| **Loot & Gacha** | `src/gacha/` | Menghasilkan drop item di koordinat tanah dan membuka efek aura pada `char.fragment.wgsl`. |
| **Seeded World Decorator** | `src/world/` | Menggunakan seed noise di `terrain.js` untuk menyebar pohon es prosedural & batu. |

---
*Dokumentasi disusun untuk pengembangan proyek Snowflow Demo.*
