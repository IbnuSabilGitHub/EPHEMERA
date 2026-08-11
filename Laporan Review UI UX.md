## Laporan Review UI/UX — SNOWFLOW

Fokus: arsitektur, bug fungsional, aksesibilitas, dan responsivitas.

---

### Yang sudah bagus

**Arsitektur state yang bersih**
- `gameState.js` + `MenuSystem.syncState()` — pola pub/sub sederhana, UI tidak polling state tiap frame untuk menu.
- Komponen reusable (`el()`, `ButtonMenu`, `Slider`, `Toggle`) — konsisten, tidak over-abstracted.

**Layering & pointer-events**
- Z-index jelas: boot `100` → nogpu `200` → pause `95` → main menu `92` → milestone `90`.
- HUD (`aim-dot`, hints, milestone) pakai `pointer-events-none` — tidak ganggu kamera/gameplay.

**Visual & responsive dasar**
- `clamp()`, `max(4vw, 40px)`, `min(78vw, 560px)` — scaling yang masuk akal.
- Boot screen + FOUC prevention di `index.html` rapi.
- `viewport-fit=cover` sudah ada.

**HUD event-driven**
- `MilestoneNotif` queue-based, `ControlHints` persist via `progress.js` — pola yang tepat.

**Focus styling**
- `.btn-menu`, `.btn-preset`, `.slider-track` punya `focus:ring` — keyboard user tidak sepenuhnya ditinggal.

---

### Bug fungsional (prioritas tinggi)

**1. Tab dari main menu tidak pernah terbuka**

```22:28:src/ui/components/mainMenu.js
    const openPauseTab = (tabId) => {
        setGameState(GAME_STATES.PAUSED);
        const modal = document.getElementById('pause-modal');
        if (modal) {
            const tabBtn = modal.querySelector(`[data-tab="${tabId}"]`);
            if (tabBtn) tabBtn.click();
        }
```

`pauseMenu.js` tidak punya atribut `data-tab`. Sidebar pakai `switchTab('settings'|'skills'|'custom')` via `onClick`. Akibatnya:
- `SYSTEM_CONFIG` → kebetulan benar (default tab = settings)
- `NEURAL_TREE` / `AESTHETICS` → **selalu buka tab Settings**, bukan tab yang dimaksud

**2. Slider audio MASTER & WIND tidak terhubung ke audio**

`masterAudio` dan `windAudio` hanya ada di `settingsTab.js` — tidak dibaca oleh `ambient.js`, `footstep.js`, atau sistem audio lain. Slider bisa digeser tapi **tidak mengubah suara**.

`sfxAudio` sebagian jalan (callback ke `setSFXVolume`), tapi `masterAudio`/`windAudio` mati total.

**3. Control hints muncul terlalu awal**

`ControlHints` di-instantiate di `main.js` line 189 (saat boot), bukan saat `PLAYING`. Timer 10 detik mulai dari situ — hints bisa tampil di **main menu / akhir loading**, bukan "10 detik pertama gameplay" seperti komentar di file.

**4. ESC / RESUME dari pause (dibuka dari main menu) langsung ke PLAYING**

Flow: Main Menu → `SYSTEM_CONFIG` → `PAUSED` → tekan ESC/RESUME → `PLAYING` + `requestPointerLock()` tanpa lewat `INITIALIZE`. Mungkin disengaja sebagai shortcut, tapi inkonsisten dengan tombol `INITIALIZE` dan bisa membingungkan.

**5. Preset tidak sync UI widget di pause menu**

`applyPreset()` di settings tab mengubah `S` tapi slider/toggle di pause menu **tidak di-refresh**. Overlay debug punya `_syncWidgets()` — pause menu tidak. Klik ULTRA/HIGH/BALANCED → nilai di belakang berubah, UI tetap tampil nilai lama.

---

### Bug / inkonsistensi menengah

**6. Duplikasi hint system**
- `#hint` di `index.html` — dikontrol `loading.js`, muncul 6 detik setelah boot
- `#control-hints` di `hints.js` — HUD terpisah

Dua sistem hint berbeda, timing overlap, pesan sedikit beda ("esc for settings" vs "Esc: Menu / Settings").

**7. Tombol H tidak konsisten**
- `H` menyembunyikan milestone + control hints via `setVisible()`
- Tidak memanggil `fade()` / `setHintsShown()` — timer 10 detik tetap jalan di background
- `aim-dot` **tidak** ikut disembunyikan saat H ditekan

**8. Skill tree = mock UI**
- `4 SP` hardcoded, upgrade button hanya ubah teks lalu `disabled` — tidak ada state/progression nyata. OK untuk demo, tapi bisa menyesatkan user.

**9. Kontrol spell di settings tab kurang akurat**

```99:107:src/ui/components/settingsTab.js
    const controlsList = [
        ...
        { key: '1, 3 – 6', desc: 'Spell' },
        { key: 'LMB', desc: 'Ribbon' },
```

Key `2` = Glacial Shards (edge-trigger), Ribbon = hold LMB — mapping di UI tidak selaras dengan `spellSystem.js` / `input.js`.

**10. `Slider` bypass `set()` untuk sebagian key**

`Slider` langsung mutasi `stateObj[key]` kecuali ada `onChangeCallback`. Hanya `resolutionScale` dan `sfxAudio` yang lewat `set()`. Toggle di settings tab OK karena callback-nya panggil `set()`.

---

### Aksesibilitas & input

| Area | Status |
|------|--------|
| Keyboard focus di menu | Ada `focus:ring`, tapi tidak ada initial focus / roving tabindex |
| Gamepad navigation | Tidak ada |
| Toggle | `role="switch"` + `aria-checked` — bagus, tapi tanpa `aria-label` |
| Label ↔ input | `<label>` tidak di-associate dengan `for`/`id` |
| Safe area inset | `viewport-fit=cover` ada, tapi tidak ada `env(safe-area-inset-*)` di UI |
| Bahasa campur | UI Inggris + deskripsi Indonesia ("Bergerak", "Selesai") — inkonsisten tapi bukan bug |

---

### Responsivitas

**Pause menu di layar sempit**
- Layout `flex-row` + sidebar `min-w-[320px]` — di mobile (<640px) konten kanan bisa sangat sempit atau overflow horizontal.
- `customizationTab` grid `sm:grid-cols-5` — di mobile jadi 1 kolom (OK).

**Control hints horizontal**
- 6 item dalam satu baris `flex gap-4` — bisa overflow/terpotong di layar kecil.

**Milestone notif**
- `whitespace-nowrap` — label panjang bisa keluar layar di mobile.

---

### Kode berkualitas (minor)

**Baik:**
- `dom.js` helper ringkas dan fleksibel
- `overlay.js` `_txt()` dengan cache `._v` — hindari DOM thrashing
- `menuSystem` tipis, satu tanggung jawab

**Perlu perhatian:**
- `innerHTML` di `mainMenu.js` setelah `ButtonMenu()` — onClick tetap jalan, tapi pola fragile kalau ada refactor
- Settings diduplikasi antara `overlay.js` (F1 debug) dan `settingsTab.js` (pause menu) — dua sumber kebenaran UI
- `applyPreset` set `S.preset` langsung, bukan lewat `set()` — listener tidak terpanggil untuk key `preset`

---

### Ringkasan prioritas

| # | Issue | Severity |
|---|-------|----------|
| 1 | `data-tab` mismatch — NEURAL_TREE & AESTHETICS dari main menu salah tab | **Tinggi** |
| 2 | MASTER_VOL & AMBIENT_WIND slider tidak fungsional | **Tinggi** |
| 3 | Control hints timer mulai saat boot, bukan saat play | **Sedang** |
| 4 | Preset tidak refresh widget di pause settings | **Sedang** |
| 5 | ESC dari pause (via main menu) skip INITIALIZE | **Sedang** (design?) |
| 6 | Dua sistem hint overlap | **Rendah** |
| 7 | H tidak hide aim-dot / tidak cancel hint timer | **Rendah** |
| 8 | Mobile pause layout + hints overflow | **Rendah** |

---

Secara keseluruhan arsitektur UI solid untuk demo — state machine bersih, komponen reusable, layering benar. Masalah utama ada di **wiring fungsional** (tab navigation, audio sliders, timing hints) dan **sinkronisasi state ↔ widget**, bukan di visual design.
