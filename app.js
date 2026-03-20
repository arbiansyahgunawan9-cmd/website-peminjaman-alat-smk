const App = (() => {
  const LS_KEY = "peminjaman_alat_full_v2";

  // ===== Utils =====
  const nowISO = () => new Date().toISOString();

  const uid = (p = "ID") =>
    `${p}-${Math.random().toString(16).slice(2, 8)}-${Date.now().toString(16)}`;

  // Date input (YYYY-MM-DD) -> ISO memakai waktu lokal (tanpa efek jam 07:00)
  function dateOnlyToISO(dateStr, hour = 0, minute = 0, second = 0) {
    if (!dateStr) return null;
    const [y, m, d] = dateStr.split("-").map(Number);
    const local = new Date(y, (m - 1), d, hour, minute, second, 0); // local time
    return local.toISOString();
  }

  // ISO -> tampil lokal
  const fmtDate = (iso) => {
    if (!iso) return "-";
    return new Date(iso).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" });
  };

  const loadDB = () => {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return null;
    try { return JSON.parse(raw); } catch { return null; }
  };
  const saveDB = (db) => localStorage.setItem(LS_KEY, JSON.stringify(db));

  // ✅ biar DB lama aman (kalau belum punya field baru)
  function ensureDB(db) {
    if (!db) return db;
    if (!Array.isArray(db.denda)) db.denda = [];
    return db;
  }

  function seedDemo(force = false) {
    if (!force && loadDB()) return;

    const db = {
      users: [
        { id: "U-ADMIN", username: "admin", password: "admin123", role: "ADMIN", name: "Administrator" },
        { id: "U-PETUGAS", username: "petugas", password: "petugas123", role: "PETUGAS", name: "Petugas" },
        { id: "U-PEMINJAM", username: "peminjam", password: "peminjam123", role: "PEMINJAM", name: "Peminjam" },
      ],
      alat: [
        { id: "A-001", nama: "Kamera DSLR", kategori: "Elektronik", stok: 3, kondisi: "Baik" },
        { id: "A-002", nama: "Tripod", kategori: "Aksesoris", stok: 5, kondisi: "Baik" },
        { id: "A-003", nama: "Proyektor", kategori: "Elektronik", stok: 2, kondisi: "Cukup" },
        { id: "A-004", nama: "Laptop", kategori: "Elektronik", stok: 4, kondisi: "Baik" },
        { id: "A-005", nama: "Mic Wireless", kategori: "Audio", stok: 6, kondisi: "Baik" },
      ],
      /*
        status:
        - DIAJUKAN
        - DISETUJUI
        - DITOLAK
        - MENUNGGU_KONFIRMASI (peminjam ajukan pengembalian)
        - DIKEMBALIKAN (petugas/admin konfirmasi)
      */
      peminjaman: [],
      denda: [], // ✅ fitur baru
      log: [{ id: uid("LOG"), waktu: nowISO(), aksi: "Init data demo", oleh: "SYSTEM" }],
      session: null
    };
    saveDB(db);
  }

  // ===== Toast =====
  let toastEl, toastTitle, toastMsg, toastTimer;
  function toast(title, msg) {
    if (!toastEl) return;
    toastTitle.textContent = title;
    toastMsg.textContent = msg;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("show"), 2600);
  }

  // ===== Reveal =====
  function setupReveal() {
    const els = document.querySelectorAll(".reveal");
    if (!els.length) return;
    const io = new IntersectionObserver((entries) => {
      entries.forEach(e => {
        if (e.isIntersecting) {
          e.target.classList.add("show");
          io.unobserve(e.target);
        }
      });
    }, { threshold: 0.12 });
    els.forEach(el => io.observe(el));
  }

  // ===== Modal (Tambah Barang) =====
  function openModal(id) {
    const m = document.getElementById(id);
    if (!m) return;
    m.classList.add("show");
    m.setAttribute("aria-hidden", "false");
  }
  function closeModal(id) {
    const m = document.getElementById(id);
    if (!m) return;
    m.classList.remove("show");
    m.setAttribute("aria-hidden", "true");
  }

  // ===== DB helpers =====
  const getDB = () => ensureDB(loadDB());
  const setDB = (db) => saveDB(db);

  function currentUser() {
    const db = getDB();
    if (!db?.session) return null;
    return db.users.find(u => u.id === db.session.userId) || null;
  }

  function addLog(aksi) {
    const db = getDB();
    const u = currentUser();
    db.log.unshift({
      id: uid("LOG"),
      waktu: nowISO(),
      aksi,
      oleh: u ? `${u.name} (${u.role})` : "SYSTEM"
    });
    setDB(db);
  }

  function initCommon() {
    seedDemo(false);
    toastEl = document.getElementById("toast");
    toastTitle = document.getElementById("toastTitle");
    toastMsg = document.getElementById("toastMsg");
    setupReveal();
  }

  // ===== Guards =====
  function guardAuth() { if (!currentUser()) window.location.href = "login.html"; }
  function guardGuest() { if (currentUser()) window.location.href = "dashboard.html"; }

  // ===== Auth actions =====
  function doLogin(username, password) {
    const db = getDB();
    const u = db.users.find(x =>
      x.username.toLowerCase() === username.toLowerCase() && x.password === password
    );
    if (!u) return false;
    db.session = { userId: u.id, loginAt: nowISO() };
    setDB(db);
    addLog("Login");
    return true;
  }
  function doLogout() {
    const db = getDB();
    db.session = null;
    setDB(db);
    addLog("Logout");
  }

  function doRegister(name, username, password, role = "PEMINJAM") {
    const db = getDB();
    const exists = db.users.some(u => u.username.toLowerCase() === username.toLowerCase());
    if (exists) return { ok: false, msg: "Username sudah dipakai" };

    db.users.push({ id: uid("U"), username, password, role, name });
    setDB(db);

    db.log.unshift({ id: uid("LOG"), waktu: nowISO(), aksi: `Register user: ${name} (${role})`, oleh: "SYSTEM" });
    setDB(db);

    return { ok: true };
  }

  // ===== Bind pages =====
  function bindLoginPage() {
    const rolePick = document.getElementById("loginRole");
    const u = document.getElementById("loginUsername");
    const p = document.getElementById("loginPassword");
    const btnLogin = document.getElementById("btnLogin");
    const btnReset = document.getElementById("btnResetDemo");

    rolePick?.addEventListener("change", () => {
      const v = rolePick.value;
      if (v === "ADMIN") u.value = "admin";
      else if (v === "PETUGAS") u.value = "petugas";
      else if (v === "PEMINJAM") u.value = "peminjam";
    });

    btnLogin?.addEventListener("click", () => {
      const wantedRole = rolePick?.value || "AUTO";
      const uu = u.value.trim();
      const pp = p.value.trim();
      if (!uu || !pp) return toast("Gagal", "Username & password wajib diisi");

      const db = getDB();
      if (!db) return toast("Gagal", "Database belum siap. Klik Reset Demo.");

      const found = db.users.find(x =>
        x.username.toLowerCase() === uu.toLowerCase() && x.password === pp
      );
      if (!found) return toast("Gagal", "Username / password salah");

      if (wantedRole !== "AUTO" && found.role !== wantedRole) {
        return toast("Gagal", `Role tidak sesuai. Akun ini adalah ${found.role}.`);
      }

      if (!doLogin(uu, pp)) return toast("Gagal", "Login gagal");

      toast("Berhasil", `Login sebagai ${found.role}`);
      window.location.href = "dashboard.html";
    });

    btnReset?.addEventListener("click", () => {
      if (!confirm("Reset demo? Ini menghapus data localStorage.")) return;
      localStorage.removeItem(LS_KEY);
      seedDemo(true);
      toast("Berhasil", "Data demo direset");
    });
  }

  function bindRegisterPage() {
    const r = document.getElementById("regRole");
    const n = document.getElementById("regName");
    const u = document.getElementById("regUsername");
    const p1 = document.getElementById("regPassword");
    const p2 = document.getElementById("regPassword2");
    const btn = document.getElementById("btnRegister");

    btn?.addEventListener("click", () => {
      const role = (r?.value || "PEMINJAM").trim();
      const name = n.value.trim();
      const user = u.value.trim();
      const a = p1.value.trim();
      const b = p2.value.trim();

      if (!name || !user || !a || !b) return toast("Gagal", "Semua field wajib diisi");
      if (a.length < 4) return toast("Gagal", "Password minimal 4 karakter");
      if (a !== b) return toast("Gagal", "Konfirmasi password tidak sama");
      if (!["ADMIN", "PETUGAS", "PEMINJAM"].includes(role)) return toast("Gagal", "Role tidak valid");

      const res = doRegister(name, user, a, role);
      if (!res.ok) return toast("Gagal", res.msg);

      toast("Berhasil", `Akun ${role} dibuat. Silakan login.`);
      window.location.href = "login.html";
    });
  }

  // ===== Role menu =====
  function menuForRole(role) {
    const common = [
      { key: "DASH", label: "Dashboard" },
      { key: "ALAT", label: "Dashboard alat" },
    ];

    if (role === "ADMIN") {
      return common.concat([
        { key: "USERS", label: "Kelola Pengguna" },
        { key: "ALAT", label: "Kelola Alat" },
        { key: "PINJAM", label: "Persetujuan Peminjaman" },
        { key: "KEMBALI", label: "Dashboard Pengembalian" },
        { key: "DENDA", label: "Denda Keterlambatan" }, // ✅ baru
        { key: "LAP", label: "Cetak Laporan" },
        { key: "LOG", label: "Log Aktivitas" },
      ]);
    }
    if (role === "PETUGAS") {
      return common.concat([
        { key: "PINJAM", label: "Persetujuan Peminjaman" },
        { key: "KEMBALI", label: "Dashboard Pengembalian" },
        { key: "DENDA", label: "Denda Keterlambatan" }, // ✅ baru
        { key: "LAP", label: "Cetak Laporan" },
        { key: "LOG", label: "Log Aktivitas" },
      ]);
    }

    return common.concat([
      { key: "AJU", label: "Ajukan Peminjaman" },
      { key: "STATUS", label: "Status Peminjaman" },
      { key: "KEMBALIKAN_SAYA", label: "Pengembalian Saya" },
    ]);
  }

  // ===== KPI =====
  function calcKPIs(db) {
    const kAlat = document.getElementById("kpiAlat");
    const kPin = document.getElementById("kpiPinjam");
    const kDis = document.getElementById("kpiDisetujui");
    const kTer = document.getElementById("kpiTerlambat");
    if (!kAlat) return;

    kAlat.textContent = db.alat.length;
    kPin.textContent = db.peminjaman.length;
    kDis.textContent = db.peminjaman.filter(p => p.status === "DISETUJUI").length;

    const now = new Date();
    const terlambat = db.peminjaman.filter(p => {
      if (p.status !== "DISETUJUI") return false;
      if (!p.tanggalKembaliRencana) return false;
      return new Date(p.tanggalKembaliRencana) < now;
    }).length;

    kTer.textContent = terlambat;
  }

  // ===== Badges =====
  function badgeStatus(st) {
    if (st === "DIAJUKAN") return `<span class="badge info">Diajukan</span>`;
    if (st === "DISETUJUI") return `<span class="badge ok">Disetujui</span>`;
    if (st === "DITOLAK") return `<span class="badge bad">Ditolak</span>`;
    if (st === "MENUNGGU_KONFIRMASI") return `<span class="badge warn">Menunggu Konfirmasi</span>`;
    if (st === "DIKEMBALIKAN") return `<span class="badge info">Dikembalikan</span>`;
    return `<span class="badge">${st}</span>`;
  }

  // ===== DENDA helpers =====
  function rupiah(n) {
    return "Rp " + Number(n || 0).toLocaleString("id-ID");
  }
  function daysLate(dueISO) {
    if (!dueISO) return 0;
    const due = new Date(dueISO);
    const now = new Date();
    const diff = now - due;
    return Math.max(0, Math.ceil(diff / (1000 * 60 * 60 * 24)));
  }

  function renderDenda(db) {
    const now = new Date();

    const telatCards = db.peminjaman
      .filter(p => p.status === "DISETUJUI" && p.tanggalKembaliRencana && new Date(p.tanggalKembaliRencana) < now)
      .map(p => {
        const alat = db.alat.find(a => a.id === p.alatId);
        const peminjam = db.users.find(u => u.id === p.peminjamId);
        const hari = daysLate(p.tanggalKembaliRencana);
        const nominal = (p.jumlah || 1) * 10000; // ✅ 10k per barang (sekali telat)
        const sudah = !!p.denda;

        return `
          <div class="item-card reveal">
            <h3 class="item-title">${peminjam ? peminjam.name : p.peminjamId}</h3>
            <div class="item-meta">
              <span class="chip">${alat ? alat.nama : p.alatId}</span>
              <span class="chip">Jumlah: <b>${p.jumlah}</b></span>
              <span class="chip">Telat: <b>${hari} hari</b></span>
            </div>

            <div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap;align-items:center">
              <span class="badge bad">Denda: <b>${rupiah(nominal)}</b></span>
              <span class="badge info">Rencana: <b>${fmtDate(p.tanggalKembaliRencana)}</b></span>
            </div>

            <div style="margin-top:12px" class="form one">
              <div>
                <label>Catatan Petugas (opsional)</label>
                <input data-note="${p.id}" placeholder="misal: janji bayar besok" ${sudah ? "disabled" : ""}/>
              </div>
            </div>

            <div class="row mt12">
              ${sudah
                ? `<span class="badge ok">Sudah dicatat</span>`
                : `<button class="btn primary" data-act="catatDenda" data-id="${p.id}" type="button">Catat Denda</button>`
              }
            </div>
          </div>
        `;
      }).join("");

    const rows = (db.denda || []).slice().reverse().map(d => {
      const alat = db.alat.find(a => a.id === d.alatId);
      const peminjam = db.users.find(u => u.id === d.peminjamId);
      return `
        <tr>
          <td class="mono">${d.id}</td>
          <td>${peminjam ? peminjam.name : d.peminjamId}
            <div class="muted small">${alat ? alat.nama : d.alatId} • jumlah ${d.jumlah}</div>
          </td>
          <td>${d.hariTerlambat} hari</td>
          <td><b>${rupiah(d.nominal)}</b></td>
          <td>${fmtDate(d.dicatatWaktu)}</td>
          <td class="muted small">${d.catatan || "-"}</td>
        </tr>
      `;
    }).join("");

    return `
      <div class="reveal show">
        <p class="muted small">
          Aturan: <b>Rp10.000 per 1 barang</b> jika telat melewati tanggal rencana kembali.
        </p>
        <div class="sep"></div>

        <h3 style="margin:0 0 10px 0">Daftar Telat (Perlu Dicatat)</h3>
        <div class="cards">
          ${telatCards || `<p class="muted">Belum ada yang telat.</p>`}
        </div>

        <div class="sep"></div>

        <h3 style="margin:0 0 10px 0">Riwayat Denda</h3>
        <div class="table-wrap">
          <table>
            <thead>
              <tr><th>ID</th><th>Peminjam</th><th>Telat</th><th>Nominal</th><th>Waktu</th><th>Catatan</th></tr>
            </thead>
            <tbody>
              ${rows || `<tr><td colspan="6" class="muted">Belum ada denda dicatat.</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  // ===== Pages =====
  function renderDashboardHome(user) {
    if (user.role === "ADMIN") {
      return `
        <div class="reveal show">
          <p class="muted">Halo <b>${user.name}</b>. Kamu login sebagai <b>ADMIN</b>.</p>
          <div class="sep"></div>
          <div class="cards">
            <div class="item-card"><h3 class="item-title">Kelola Pengguna</h3><div class="item-meta"><span class="chip">CRUD User</span><span class="chip">Admin/Petugas/Peminjam</span></div></div>
            <div class="item-card"><h3 class="item-title">Kelola Alat</h3><div class="item-meta"><span class="chip">CRUD Alat</span><span class="chip">Stok & kondisi</span></div></div>
            <div class="item-card"><h3 class="item-title">Persetujuan</h3><div class="item-meta"><span class="chip">Setujui/Tolak</span><span class="chip">Validasi stok</span></div></div>
            <div class="item-card"><h3 class="item-title">Dashboard Pengembalian</h3><div class="item-meta"><span class="chip">Konfirmasi</span><span class="chip">Pantau terlambat</span></div></div>
            <div class="item-card"><h3 class="item-title">Laporan</h3><div class="item-meta"><span class="chip">Rekap alat</span><span class="chip">Rekap peminjaman</span></div></div>
            <div class="item-card"><h3 class="item-title">Log Aktivitas</h3><div class="item-meta"><span class="chip">Audit trail</span><span class="chip">Monitoring</span></div></div>
          </div>
        </div>
      `;
    }
    if (user.role === "PETUGAS") {
      return `
        <div class="reveal show">
          <p class="muted">Halo <b>${user.name}</b>. Kamu login sebagai <b>PETUGAS</b>.</p>
          <div class="sep"></div>
          <div class="cards">
            <div class="item-card"><h3 class="item-title">Persetujuan</h3><div class="item-meta"><span class="chip">Setujui/Tolak</span><span class="chip">Stok otomatis</span></div></div>
            <div class="item-card"><h3 class="item-title">Dashboard Pengembalian</h3><div class="item-meta"><span class="chip">Konfirmasi</span><span class="chip">Pantau terlambat</span></div></div>
            <div class="item-card"><h3 class="item-title">Dashboard Barang</h3><div class="item-meta"><span class="chip">Cek stok</span><span class="chip">Cek kondisi</span></div></div>
            <div class="item-card"><h3 class="item-title">Laporan</h3><div class="item-meta"><span class="chip">Cetak</span><span class="chip">Rekap</span></div></div>
            <div class="item-card"><h3 class="item-title">Log</h3><div class="item-meta"><span class="chip">Audit</span><span class="chip">Riwayat</span></div></div>
          </div>
        </div>
      `;
    }
    return `
      <div class="reveal show">
        <p class="muted">Halo <b>${user.name}</b>. Kamu login sebagai <b>PEMINJAM</b>.</p>
        <div class="sep"></div>
        <div class="cards">
          <div class="item-card"><h3 class="item-title">1) Lihat Barang</h3><div class="item-meta"><span class="chip">Dashboard Barang</span><span class="chip">Stok & kondisi</span></div></div>
          <div class="item-card"><h3 class="item-title">2) Ajukan</h3><div class="item-meta"><span class="chip">Form pengajuan</span><span class="chip">Status Diajukan</span></div></div>
          <div class="item-card"><h3 class="item-title">3) Menunggu</h3><div class="item-meta"><span class="chip">Diproses petugas</span><span class="chip">Setujui/Tolak</span></div></div>
          <div class="item-card"><h3 class="item-title">4) Pengembalian</h3><div class="item-meta"><span class="chip">Isi form kembali</span><span class="chip">Konfirmasi petugas</span></div></div>
        </div>
      </div>
    `;
  }

  // ✅ RENDER BARANG + TOMBOL HAPUS (ADMIN/PETUGAS)
  function renderBarang(db) {
    const categories = Array.from(new Set(db.alat.map(a => a.kategori)));
    const u = currentUser();
    const canManage = u && (u.role === "ADMIN" || u.role === "PETUGAS");

    const makeCards = (list) => (list.map(a => {
      const stokBadge = a.stok === 0
        ? `<span class="badge bad">Stok Habis</span>`
        : a.stok <= 2 ? `<span class="badge warn">Stok Menipis</span>`
          : `<span class="badge ok">Stok Aman</span>`;

      const btnDel = canManage
        ? `<button class="btn bad" data-act="delBarang" data-id="${a.id}" type="button">Hapus</button>`
        : ``;

      return `
        <div class="item-card reveal">
          <h3 class="item-title">${a.nama}</h3>
          <div class="item-meta">
            <span class="chip mono">${a.id}</span>
            <span class="chip">${a.kategori}</span>
            <span class="chip">Kondisi: ${a.kondisi}</span>
          </div>
          <div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap;align-items:center">
            <span class="badge info">Stok: <b>${a.stok}</b></span>
            ${stokBadge}
            ${btnDel ? `<span style="flex:1"></span>${btnDel}` : ``}
          </div>
        </div>
      `;
    }).join("") || `<p class="muted">Belum ada barang.</p>`);

    return `
      <div class="reveal show">
        <div class="form">
          <div>
            <label>Cari barang</label>
            <input id="qBarang" placeholder="ketik nama alat / kode..." />
          </div>
          <div>
            <label>Filter kategori</label>
            <select id="fKat">
              <option value="">Semua</option>
              ${categories.map(k => `<option value="${k}">${k}</option>`).join("")}
            </select>
          </div>
        </div>
        <div class="sep"></div>
        <div id="barangCards" class="cards">${makeCards(db.alat)}</div>
      </div>
    `;
  }

  function renderUsers(db) {
    const rows = db.users.map(u => `
      <tr>
        <td class="mono">${u.id}</td>
        <td>${u.name}<div class="muted small mono">${u.username}</div></td>
        <td>${u.role}</td>
        <td class="row">
          <button class="btn warn" data-act="editUser" data-id="${u.id}" type="button">Edit</button>
          ${u.id !== "U-ADMIN" ? `<button class="btn bad" data-act="delUser" data-id="${u.id}" type="button">Hapus</button>` : ``}
        </td>
      </tr>
    `).join("");

    return `
      <div class="reveal show">
        <div class="form">
          <div><label>Nama</label><input id="uName" placeholder="Nama lengkap" /></div>
          <div><label>Role</label>
            <select id="uRole">
              <option value="ADMIN">ADMIN</option>
              <option value="PETUGAS">PETUGAS</option>
              <option value="PEMINJAM">PEMINJAM</option>
            </select>
          </div>
          <div><label>Username</label><input id="uUser" placeholder="username" /></div>
          <div><label>Password</label><input id="uPass" placeholder="password" /></div>
        </div>
        <div class="row mt12">
          <button class="btn primary" id="btnSaveUser" type="button">Tambah Pengguna</button>
          <span class="muted small" id="uHint">Mode tambah</span>
        </div>

        <div class="sep"></div>
        <table>
          <thead><tr><th>ID</th><th>Pengguna</th><th>Role</th><th>Aksi</th></tr></thead>
          <tbody>${rows || `<tr><td colspan="4" class="muted">Belum ada data.</td></tr>`}</tbody>
        </table>
      </div>
    `;
  }

  function renderAlat(db) {
    const rows = db.alat.map(a => `
      <tr>
        <td class="mono">${a.id}</td>
        <td>${a.nama}<div class="muted small">${a.kategori}</div></td>
        <td>${a.stok}</td>
        <td>${a.kondisi}</td>
        <td class="row">
          <button class="btn warn" data-act="editAlat" data-id="${a.id}" type="button">Edit</button>
          <button class="btn bad" data-act="delAlat" data-id="${a.id}" type="button">Hapus</button>
        </td>
      </tr>
    `).join("");

    return `
      <div class="reveal show">
        <div class="form">
          <div><label>Nama Alat</label><input id="aNama" placeholder="contoh: Laptop" /></div>
          <div><label>Kategori</label><input id="aKat" placeholder="contoh: Elektronik" /></div>
          <div><label>Stok</label><input id="aStok" type="number" min="0" value="0" /></div>
          <div><label>Kondisi</label>
            <select id="aKon">
              <option value="Baik">Baik</option>
              <option value="Cukup">Cukup</option>
              <option value="Rusak">Rusak</option>
            </select>
          </div>
        </div>

        <div class="row mt12">
          <button class="btn primary" id="btnSaveAlat" type="button">Tambah Alat</button>
          <span class="muted small" id="aHint">Mode tambah</span>
        </div>

        <div class="sep"></div>
        <table>
          <thead><tr><th>ID</th><th>Alat</th><th>Stok</th><th>Kondisi</th><th>Aksi</th></tr></thead>
          <tbody>${rows || `<tr><td colspan="5" class="muted">Belum ada data.</td></tr>`}</tbody>
        </table>
      </div>
    `;
  }

  function renderPersetujuan(db) {
    const rows = db.peminjaman.map(p => {
      const alat = db.alat.find(a => a.id === p.alatId);
      const peminjam = db.users.find(u => u.id === p.peminjamId);
      const canAct = p.status === "DIAJUKAN";
      return `
        <tr>
          <td class="mono">${p.id}</td>
          <td>${peminjam ? peminjam.name : p.peminjamId}
            <div class="muted small">${alat ? alat.nama : p.alatId} • jumlah ${p.jumlah}</div>
          </td>
          <td>${fmtDate(p.tanggalPinjam)}<div class="muted small">Kembali: ${fmtDate(p.tanggalKembaliRencana)}</div></td>
          <td>${badgeStatus(p.status)}</td>
          <td class="row">
            ${canAct ? `
              <button class="btn good" data-act="acc" data-id="${p.id}" type="button">Setujui</button>
              <button class="btn bad" data-act="rej" data-id="${p.id}" type="button">Tolak</button>
            ` : `<span class="muted small">-</span>`}
          </td>
        </tr>
      `;
    }).join("");

    return `
      <div class="reveal show">
        <div class="table-wrap">
          <table>
            <thead><tr><th>ID</th><th>Peminjam</th><th>Tanggal</th><th>Status</th><th>Aksi</th></tr></thead>
            <tbody>${rows || `<tr><td colspan="5" class="muted">Belum ada data.</td></tr>`}</tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderDashboardPengembalian(db) {
    const rows = db.peminjaman
      .filter(p => ["DISETUJUI", "MENUNGGU_KONFIRMASI", "DIKEMBALIKAN"].includes(p.status))
      .map(p => {
        const alat = db.alat.find(a => a.id === p.alatId);
        const peminjam = db.users.find(u => u.id === p.peminjamId);
        const terlambat = p.status === "DISETUJUI" && p.tanggalKembaliRencana && (new Date(p.tanggalKembaliRencana) < new Date());
        const canConfirm = p.status === "MENUNGGU_KONFIRMASI";
        const kond = p.pengembalian?.kondisiBarang || "-";
        const cat = p.pengembalian?.catatan ? `<div class="muted small">Catatan: ${p.pengembalian.catatan}</div>` : ``;

        return `
          <tr>
            <td class="mono">${p.id}</td>
            <td>${peminjam ? peminjam.name : p.peminjamId}
              <div class="muted small">${alat ? alat.nama : p.alatId} • jumlah ${p.jumlah}</div>
              <div class="muted small">Kondisi (klaim): <b>${kond}</b></div>
              ${cat}
            </td>
            <td>${fmtDate(p.tanggalKembaliRencana)}</td>
            <td>
              ${p.status === "DISETUJUI"
                ? (terlambat ? `<span class="badge bad">Terlambat</span>` : `<span class="badge ok">Aktif</span>`)
                : badgeStatus(p.status)}
            </td>
            <td class="row">
              ${canConfirm
                ? `<button class="btn good" data-act="confirmReturn" data-id="${p.id}" type="button">Konfirmasi</button>`
                : `<span class="muted small">-</span>`}
            </td>
          </tr>
        `;
      }).join("");

    return `
      <div class="reveal show">
        <p class="muted small">
          Alur: Peminjam isi <b>Form Pengembalian</b> → status <b>Menunggu Konfirmasi</b> → Petugas/Admin <b>Konfirmasi</b> → stok kembali.
        </p>
        <div class="sep"></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>ID</th><th>Detail</th><th>Rencana Kembali</th><th>Status</th><th>Aksi</th></tr></thead>
            <tbody>${rows || `<tr><td colspan="5" class="muted">Belum ada data.</td></tr>`}</tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderAjukan(db) {
    const options = db.alat.map(a => `<option value="${a.id}">${a.nama} (stok: ${a.stok})</option>`).join("");
    return `
      <div class="reveal show">
        <div class="form">
          <div><label>Pilih Alat</label><select id="pAlat">${options}</select></div>
          <div><label>Jumlah</label><input id="pJumlah" type="number" min="1" value="1" /></div>
          <div><label>Tanggal Pinjam</label><input id="pTglPinjam" type="date" /></div>
          <div><label>Tanggal Kembali (Rencana)</label><input id="pTglKembali" type="date" /></div>
          <div style="grid-column:1/-1"><label>Keperluan</label><textarea id="pKet" rows="3" placeholder="Tuliskan keperluan..."></textarea></div>
        </div>
        <div class="row mt12">
          <button id="btnAjukan" class="btn primary" type="button">Ajukan</button>
        </div>
        <div class="sep"></div>
        <p class="muted small">
          Pengajuan akan berstatus <b>DIAJUKAN</b> sampai disetujui Admin/Petugas.
          <br/>Catatan: <b>Waktu peminjaman</b> akan tersimpan sesuai jam nyata saat kamu klik Ajukan.
        </p>
      </div>
    `;
  }

  function renderStatus(db, user) {
    const my = db.peminjaman.filter(p => p.peminjamId === user.id);
    const rows = my.map(p => {
      const alat = db.alat.find(a => a.id === p.alatId);
      const canReturn = p.status === "DISETUJUI";
      return `
        <tr>
          <td class="mono">${p.id}</td>
          <td>${alat ? alat.nama : p.alatId}<div class="muted small">Jumlah: ${p.jumlah}</div></td>
          <td>${fmtDate(p.tanggalPinjam)}<div class="muted small">Rencana: ${fmtDate(p.tanggalKembaliRencana)}</div></td>
          <td>${badgeStatus(p.status)}</td>
          <td class="row">
            ${canReturn ? `<button class="btn warn" data-act="goReturnForm" data-id="${p.id}" type="button">Kembalikan (Isi Form)</button>` : `<span class="muted small">-</span>`}
          </td>
        </tr>
      `;
    }).join("");

    return `
      <div class="reveal show">
        <div class="table-wrap">
          <table>
            <thead><tr><th>ID</th><th>Alat</th><th>Tanggal</th><th>Status</th><th>Aksi</th></tr></thead>
            <tbody>${rows || `<tr><td colspan="5" class="muted">Belum ada data.</td></tr>`}</tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderPengembalianSaya(db, user) {
    const eligible = db.peminjaman
      .filter(p => p.peminjamId === user.id && p.status === "DISETUJUI");

    const history = db.peminjaman
      .filter(p => p.peminjamId === user.id && ["MENUNGGU_KONFIRMASI", "DIKEMBALIKAN"].includes(p.status));

    const options = eligible.map(p => {
      const alat = db.alat.find(a => a.id === p.alatId);
      return `<option value="${p.id}">
        ${p.id} • ${alat ? alat.nama : p.alatId} • jumlah ${p.jumlah} • rencana ${fmtDate(p.tanggalKembaliRencana)}
      </option>`;
    }).join("");

    const rows = history.map(p => {
      const alat = db.alat.find(a => a.id === p.alatId);
      const kond = p.pengembalian?.kondisiBarang || "-";
      const cat = p.pengembalian?.catatan || "-";
      return `
        <tr>
          <td class="mono">${p.id}</td>
          <td>${alat ? alat.nama : p.alatId}</td>
          <td>${badgeStatus(p.status)}</td>
          <td>${fmtDate(p.tanggalKembaliAktual)}</td>
          <td>${kond}<div class="muted small">${cat}</div></td>
        </tr>
      `;
    }).join("");

    return `
      <div class="reveal show">
        <p class="muted small">
          Isi form untuk mengajukan pengembalian. Setelah dikirim, status menjadi <b>Menunggu Konfirmasi</b>.
        </p>

        <div class="sep"></div>

        <div class="card reveal" style="padding:14px">
          <h3 style="margin:0 0 10px 0">Form Pengembalian</h3>

          <div class="form">
            <div style="grid-column:1/-1">
              <label>Pilih Transaksi (yang sudah disetujui)</label>
              <select id="retPeminjamanId">
                <option value="">-- Pilih transaksi --</option>
                ${options || ""}
              </select>
              ${eligible.length === 0 ? `<div class="muted small" style="margin-top:6px">Tidak ada peminjaman aktif yang bisa dikembalikan.</div>` : ``}
            </div>

            <div>
              <label>Tanggal Pengembalian</label>
              <input id="retTanggal" type="date" />
            </div>

            <div>
              <label>Kondisi Barang</label>
              <select id="retKondisi">
                <option value="Baik">Baik</option>
                <option value="Cukup">Cukup</option>
                <option value="Rusak">Rusak</option>
              </select>
            </div>

            <div style="grid-column:1/-1">
              <label>Catatan Pengembalian</label>
              <textarea id="retCatatan" rows="3" placeholder="contoh: barang dikembalikan lengkap, tidak ada kerusakan."></textarea>
            </div>

            <div style="grid-column:1/-1">
              <label>Bukti Foto (opsional)</label>
              <input id="retBukti" type="file" accept="image/*" />
              <div class="muted small" style="margin-top:6px">Bukti disimpan lokal (demo).</div>
            </div>
          </div>

          <div class="row mt12">
            <button id="btnSubmitReturn" class="btn primary" type="button" ${eligible.length === 0 ? "disabled" : ""}>
              Ajukan Pengembalian
            </button>
          </div>
        </div>

        <div class="sep"></div>

        <h3 style="margin:0 0 10px 0">Riwayat Pengembalian</h3>
        <div class="table-wrap">
          <table>
            <thead>
              <tr><th>ID</th><th>Alat</th><th>Status</th><th>Waktu Ajukan</th><th>Detail</th></tr>
            </thead>
            <tbody>
              ${rows || `<tr><td colspan="5" class="muted">Belum ada data.</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderLog(db) {
    const rows = db.log.slice(0, 200).map(l => `
      <tr><td>${fmtDate(l.waktu)}</td><td>${l.aksi}</td><td>${l.oleh}</td></tr>
    `).join("");

    return `
      <div class="reveal show">
        <div class="row" style="justify-content:space-between; margin-bottom:12px">
          <div class="muted small">Menampilkan maksimal 200 log terbaru.</div>
          <button class="btn bad" id="btnResetLog" type="button">Reset Log</button>
        </div>

        <div class="table-wrap">
          <table>
            <thead><tr><th>Waktu</th><th>Aksi</th><th>Oleh</th></tr></thead>
            <tbody>${rows || `<tr><td colspan="3" class="muted">Belum ada data.</td></tr>`}</tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderLaporan(db) {
    return `
      <div class="reveal show">
        <p class="muted">Klik tombol <b>Cetak</b> untuk mencetak laporan ringkas.</p>
        <div class="sep"></div>
        <div class="cards">
          <div class="item-card"><h3 class="item-title">Total Alat</h3><div class="item-meta"><span class="chip"><b>${db.alat.length}</b> item</span></div></div>
          <div class="item-card"><h3 class="item-title">Total Peminjaman</h3><div class="item-meta"><span class="chip"><b>${db.peminjaman.length}</b> data</span></div></div>
          <div class="item-card"><h3 class="item-title">Menunggu Konfirmasi</h3><div class="item-meta"><span class="chip"><b>${db.peminjaman.filter(p => p.status === "MENUNGGU_KONFIRMASI").length}</b> data</span></div></div>
        </div>
      </div>
    `;
  }

  // ===== Mount dashboard =====
  function mountDashboard() {
    const user = currentUser();

    const sessionPill = document.getElementById("sessionPill");
    const roleTag = document.getElementById("roleTag");
    const btnLogout = document.getElementById("btnLogout");
    const btnPrint = document.getElementById("btnPrint");
    const menuEl = document.getElementById("menu");
    const pageTitle = document.getElementById("pageTitle");
    const contentBody = document.getElementById("contentBody");

    // tombol tambah barang + modal elements
    const btnAddTool = document.getElementById("btnAddTool");
    const modalTool = document.getElementById("modalTool");
    const btnCloseModal = document.getElementById("btnCloseModal");
    const btnCancel = document.getElementById("btnCancel");
    const formTool = document.getElementById("formTool");

    if (btnAddTool) {
      btnAddTool.style.display = (user.role === "PETUGAS" || user.role === "ADMIN") ? "inline-flex" : "none";
    }

    btnAddTool?.addEventListener("click", () => openModal("modalTool"));
    btnCloseModal?.addEventListener("click", () => closeModal("modalTool"));
    btnCancel?.addEventListener("click", () => closeModal("modalTool"));

    formTool?.addEventListener("submit", (e) => {
      e.preventDefault();
      if (!(user.role === "PETUGAS" || user.role === "ADMIN")) return;

      const code = document.getElementById("toolCode").value.trim();
      const name = document.getElementById("toolName").value.trim();
      const category = document.getElementById("toolCategory").value.trim();
      const condition = document.getElementById("toolCondition").value.trim();
      const stock = Number(document.getElementById("toolStock").value);

      if (!code || !name || !category || !condition) return toast("Gagal", "Semua field wajib diisi");
      if (!Number.isFinite(stock) || stock < 0) return toast("Gagal", "Stok tidak valid");

      const db2 = getDB();
      const exists = db2.alat.some(a => a.id.toUpperCase() === code.toUpperCase());
      if (exists) return toast("Gagal", "Kode alat sudah dipakai");

      db2.alat.push({ id: code, nama: name, kategori: category, stok: stock, kondisi: condition });

      setDB(db2);
      addLog(`Tambah alat: ${name} (${code})`);
      toast("Berhasil", "Barang ditambahkan");

      formTool.reset();
      closeModal("modalTool");
      setPage("BARANG");
    });

    modalTool?.addEventListener("click", (e) => {
      if (e.target === modalTool) closeModal("modalTool");
    });

    sessionPill.textContent = `${user.name} • ${user.role}`;
    roleTag.textContent = user.role;

    let active = "DASH";
    const items = menuForRole(user.role);

    const setPage = (key) => {
      active = key;
      renderMenu();
      renderPage();
      if (window.innerWidth < 980) {
        document.querySelector(".content")?.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    };

    function renderMenu() {
      menuEl.innerHTML = items.map(it => `
        <button class="mi ${it.key === active ? "active" : ""}" data-key="${it.key}" type="button">
          <span>${it.label}</span>
          <span class="tag">${it.key}</span>
        </button>
      `).join("");

      menuEl.querySelectorAll(".mi").forEach(b => {
        b.addEventListener("click", () => setPage(b.dataset.key));
      });
    }

    async function fileToDataUrl(file) {
      if (!file) return null;
      return await new Promise((resolve) => {
        const r = new FileReader();
        r.onload = () => resolve(r.result);
        r.onerror = () => resolve(null);
        r.readAsDataURL(file);
      });
    }

    function renderPage() {
      const db = getDB();
      calcKPIs(db);

      if (active === "DASH") {
        pageTitle.textContent = "Dashboard";
        contentBody.innerHTML = renderDashboardHome(user);
        setupReveal();
        return;
      }

      if (active === "BARANG") {
        pageTitle.textContent = "Dashboard Barang";
        contentBody.innerHTML = renderBarang(db);

        const q = document.getElementById("qBarang");
        const f = document.getElementById("fKat");
        const box = document.getElementById("barangCards");

        const userNow = currentUser();
        const canManage = userNow && (userNow.role === "ADMIN" || userNow.role === "PETUGAS");

        function bindDeleteButtons() {
          if (!canManage) return;

          box.querySelectorAll("button[data-act='delBarang']").forEach(btn => {
            btn.addEventListener("click", () => {
              const alatId = btn.dataset.id;
              const db2 = getDB();
              const alat = db2.alat.find(x => x.id === alatId);
              if (!alat) return toast("Gagal", "Barang tidak ditemukan");

              const dipakai = db2.peminjaman.some(p =>
                p.alatId === alatId &&
                ["DIAJUKAN", "DISETUJUI", "MENUNGGU_KONFIRMASI"].includes(p.status)
              );
              if (dipakai) return toast("Gagal", "Barang tidak bisa dihapus karena sedang dipakai dalam peminjaman aktif");

              if (!confirm(`Hapus barang "${alat.nama}" (${alat.id})?`)) return;

              db2.alat = db2.alat.filter(x => x.id !== alatId);
              setDB(db2);
              addLog(`Hapus barang: ${alat.nama} (${alat.id})`);
              toast("Berhasil", "Barang dihapus");

              apply();
            });
          });
        }

        function rebuild(list) {
          const u = currentUser();
          const can = u && (u.role === "ADMIN" || u.role === "PETUGAS");

          box.innerHTML = (list.map(a => {
            const stokBadge = a.stok === 0
              ? `<span class="badge bad">Stok Habis</span>`
              : a.stok <= 2 ? `<span class="badge warn">Stok Menipis</span>`
                : `<span class="badge ok">Stok Aman</span>`;

            const btnDel = can
              ? `<button class="btn bad" data-act="delBarang" data-id="${a.id}" type="button">Hapus</button>`
              : ``;

            return `
              <div class="item-card reveal">
                <h3 class="item-title">${a.nama}</h3>
                <div class="item-meta">
                  <span class="chip mono">${a.id}</span>
                  <span class="chip">${a.kategori}</span>
                  <span class="chip">Kondisi: ${a.kondisi}</span>
                </div>
                <div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap;align-items:center">
                  <span class="badge info">Stok: <b>${a.stok}</b></span>
                  ${stokBadge}
                  ${btnDel ? `<span style="flex:1"></span>${btnDel}` : ``}
                </div>
              </div>
            `;
          }).join("") || `<p class="muted">Tidak ada hasil.</p>`);

          bindDeleteButtons();
          setupReveal();
        }

        const apply = () => {
          const db2 = getDB();
          const qq = q.value.trim().toLowerCase();
          const kk = f.value;

          const filtered = db2.alat.filter(a => {
            const okQ = !qq || a.nama.toLowerCase().includes(qq) || a.id.toLowerCase().includes(qq);
            const okK = !kk || a.kategori === kk;
            return okQ && okK;
          });

          rebuild(filtered);
        };

        bindDeleteButtons();
        q.addEventListener("input", apply);
        f.addEventListener("change", apply);
        setupReveal();
        return;
      }

      if (active === "USERS" && user.role === "ADMIN") {
        pageTitle.textContent = "Kelola Pengguna";
        contentBody.innerHTML = renderUsers(db);
        setupReveal();

        let editId = null;
        const uName = document.getElementById("uName");
        const uRole = document.getElementById("uRole");
        const uUser = document.getElementById("uUser");
        const uPass = document.getElementById("uPass");
        const uHint = document.getElementById("uHint");
        const btnSave = document.getElementById("btnSaveUser");

        const reset = () => {
          editId = null;
          uName.value = ""; uRole.value = "PEMINJAM"; uUser.value = ""; uPass.value = "";
          uHint.textContent = "Mode tambah";
          btnSave.textContent = "Tambah Pengguna";
        };
        reset();

        btnSave.addEventListener("click", () => {
          const db2 = getDB();
          const name = uName.value.trim();
          const role = uRole.value;
          const username = uUser.value.trim();
          const password = uPass.value.trim();
          if (!name || !username || !password) return toast("Gagal", "Nama/username/password wajib");
          const exists = db2.users.some(x => x.username.toLowerCase() === username.toLowerCase() && x.id !== editId);
          if (exists) return toast("Gagal", "Username sudah dipakai");

          if (!editId) {
            db2.users.push({ id: uid("U"), name, role, username, password });
            setDB(db2); addLog(`Tambah pengguna: ${name} (${role})`);
            toast("Berhasil", "Pengguna ditambah");
          } else {
            const uu = db2.users.find(x => x.id === editId);
            if (!uu) return;
            uu.name = name; uu.role = role; uu.username = username; uu.password = password;
            setDB(db2); addLog(`Edit pengguna: ${name} (${role})`);
            toast("Berhasil", "Pengguna diperbarui");
          }
          setPage("USERS");
        });

        contentBody.querySelectorAll("button[data-act]").forEach(b => {
          b.addEventListener("click", () => {
            const act = b.dataset.act; const id = b.dataset.id;
            const db2 = getDB();
            if (act === "delUser") {
              const t = db2.users.find(x => x.id === id);
              if (!t) return;
              if (!confirm(`Hapus pengguna ${t.name}?`)) return;
              db2.users = db2.users.filter(x => x.id !== id);
              setDB(db2); addLog(`Hapus pengguna: ${t.name}`);
              toast("Berhasil", "Pengguna dihapus");
              setPage("USERS");
            }
            if (act === "editUser") {
              const t = db2.users.find(x => x.id === id);
              if (!t) return;
              editId = id;
              uName.value = t.name; uRole.value = t.role; uUser.value = t.username; uPass.value = t.password;
              uHint.textContent = `Mode edit: ${t.id}`;
              btnSave.textContent = "Simpan Perubahan";
              toast("Edit", `Mengedit ${t.name}`);
            }
          });
        });
        return;
      }

      if (active === "ALAT" && user.role === "ADMIN") {
        pageTitle.textContent = "Kelola Alat";
        contentBody.innerHTML = renderAlat(db);
        setupReveal();

        let editId = null;
        const aNama = document.getElementById("aNama");
        const aKat = document.getElementById("aKat");
        const aStok = document.getElementById("aStok");
        const aKon = document.getElementById("aKon");
        const aHint = document.getElementById("aHint");
        const btnSave = document.getElementById("btnSaveAlat");

        const reset = () => {
          editId = null;
          aNama.value = ""; aKat.value = ""; aStok.value = 0; aKon.value = "Baik";
          aHint.textContent = "Mode tambah";
          btnSave.textContent = "Tambah Alat";
        };
        reset();

        btnSave.addEventListener("click", () => {
          const db2 = getDB();
          const nama = aNama.value.trim();
          const kategori = aKat.value.trim();
          const stok = Number(aStok.value);
          const kondisi = aKon.value;
          if (!nama || !kategori) return toast("Gagal", "Nama & kategori wajib");
          if (Number.isNaN(stok) || stok < 0) return toast("Gagal", "Stok tidak valid");

          if (!editId) {
            db2.alat.push({ id: uid("A"), nama, kategori, stok, kondisi });
            setDB(db2); addLog(`Tambah alat: ${nama}`);
            toast("Berhasil", "Alat ditambah");
          } else {
            const a = db2.alat.find(x => x.id === editId);
            if (!a) return;
            a.nama = nama; a.kategori = kategori; a.stok = stok; a.kondisi = kondisi;
            setDB(db2); addLog(`Edit alat: ${nama}`);
            toast("Berhasil", "Alat diperbarui");
          }
          setPage("ALAT");
        });

        contentBody.querySelectorAll("button[data-act]").forEach(b => {
          b.addEventListener("click", () => {
            const act = b.dataset.act; const id = b.dataset.id;
            const db2 = getDB();
            if (act === "delAlat") {
              const t = db2.alat.find(x => x.id === id);
              if (!t) return;
              if (!confirm(`Hapus alat ${t.nama}?`)) return;
              db2.alat = db2.alat.filter(x => x.id !== id);
              setDB(db2); addLog(`Hapus alat: ${t.nama}`);
              toast("Berhasil", "Alat dihapus");
              setPage("ALAT");
            }
            if (act === "editAlat") {
              const t = db2.alat.find(x => x.id === id);
              if (!t) return;
              editId = id;
              aNama.value = t.nama; aKat.value = t.kategori; aStok.value = t.stok; aKon.value = t.kondisi;
              aHint.textContent = `Mode edit: ${t.id}`;
              btnSave.textContent = "Simpan Perubahan";
              toast("Edit", `Mengedit ${t.nama}`);
            }
          });
        });
        return;
      }

      if (active === "PINJAM" && (user.role === "ADMIN" || user.role === "PETUGAS")) {
        pageTitle.textContent = "Persetujuan Peminjaman";
        contentBody.innerHTML = renderPersetujuan(db);
        setupReveal();

        contentBody.querySelectorAll("button[data-act]").forEach(btn => {
          btn.addEventListener("click", () => {
            const act = btn.dataset.act;
            const id = btn.dataset.id;
            const db2 = getDB();
            const p = db2.peminjaman.find(x => x.id === id);
            if (!p) return;

            if (act === "acc") {
              const alat = db2.alat.find(a => a.id === p.alatId);
              if (!alat) return toast("Gagal", "Alat tidak ditemukan");
              if (alat.stok < p.jumlah) return toast("Gagal", "Stok tidak mencukupi");

              alat.stok -= p.jumlah;
              p.status = "DISETUJUI";
              p.diprosesOleh = user.id;
              p.diprosesWaktu = nowISO();
              setDB(db2); addLog(`Setujui peminjaman ${id}`);
              toast("Berhasil", "Disetujui");
            }

            if (act === "rej") {
              p.status = "DITOLAK";
              p.diprosesOleh = user.id;
              p.diprosesWaktu = nowISO();
              setDB(db2); addLog(`Tolak peminjaman ${id}`);
              toast("Berhasil", "Ditolak");
            }

            setPage("PINJAM");
          });
        });

        return;
      }

      if (active === "KEMBALI" && (user.role === "ADMIN" || user.role === "PETUGAS")) {
        pageTitle.textContent = "Dashboard Pengembalian";
        contentBody.innerHTML = renderDashboardPengembalian(db);
        setupReveal();

        contentBody.querySelectorAll("button[data-act='confirmReturn']").forEach(btn => {
          btn.addEventListener("click", () => {
            const id = btn.dataset.id;
            const db2 = getDB();
            const p = db2.peminjaman.find(x => x.id === id);
            if (!p) return;

            if (!confirm("Konfirmasi barang sudah diterima?")) return;

            p.status = "DIKEMBALIKAN";
            p.dikonfirmasiOleh = user.id;
            p.dikonfirmasiWaktu = nowISO();

            const alat = db2.alat.find(a => a.id === p.alatId);
            if (alat) alat.stok += p.jumlah;

            setDB(db2);
            addLog(`Konfirmasi pengembalian ${id}`);
            toast("Berhasil", "Pengembalian dikonfirmasi");
            setPage("KEMBALI");
          });
        });

        return;
      }

      // ✅ MENU DENDA (ADMIN + PETUGAS)
      if (active === "DENDA" && (user.role === "ADMIN" || user.role === "PETUGAS")) {
        pageTitle.textContent = "Denda Keterlambatan";
        contentBody.innerHTML = renderDenda(db);
        setupReveal();

        contentBody.querySelectorAll("button[data-act='catatDenda']").forEach(btn => {
          btn.addEventListener("click", () => {
            const pid = btn.dataset.id;
            const db2 = getDB();
            const p = db2.peminjaman.find(x => x.id === pid);
            if (!p) return toast("Gagal", "Transaksi tidak ditemukan");
            if (p.denda) return toast("Info", "Denda sudah dicatat");

            const hari = daysLate(p.tanggalKembaliRencana);
            if (hari <= 0) return toast("Info", "Belum telat");

            const nominal = (p.jumlah || 1) * 10000;
            const noteInput = contentBody.querySelector(`input[data-note="${pid}"]`);
            const catatan = noteInput ? noteInput.value.trim() : "";

            const rec = {
              id: uid("DND"),
              peminjamanId: p.id,
              peminjamId: p.peminjamId,
              alatId: p.alatId,
              jumlah: p.jumlah || 1,
              hariTerlambat: hari,
              nominal,
              catatan,
              dicatatOleh: user.id,
              dicatatWaktu: nowISO()
            };

            db2.denda.push(rec);
            p.denda = { nominal, dicatatOleh: user.id, dicatatWaktu: rec.dicatatWaktu, catatan };

            setDB(db2);
            addLog(`Catat denda ${rec.id} untuk transaksi ${p.id}`);
            toast("Berhasil", `Denda dicatat: ${rupiah(nominal)}`);
            setPage("DENDA");
          });
        });

        return;
      }

      if (active === "LOG" && (user.role === "ADMIN" || user.role === "PETUGAS")) {
        pageTitle.textContent = "Log Aktivitas";
        contentBody.innerHTML = renderLog(db);
        setupReveal();

        const btnResetLog = document.getElementById("btnResetLog");
        btnResetLog?.addEventListener("click", () => {
          if (!confirm("Yakin reset log aktivitas? (Semua log akan dihapus)")) return;

          const db2 = getDB();
          db2.log = [{
            id: uid("LOG"),
            waktu: nowISO(),
            aksi: "Reset Log Aktivitas",
            oleh: `${user.name} (${user.role})`
          }];

          setDB(db2);
          toast("Berhasil", "Log aktivitas berhasil direset");
          setPage("LOG");
        });

        return;
      }

      if (active === "LAP" && (user.role === "ADMIN" || user.role === "PETUGAS")) {
        pageTitle.textContent = "Laporan";
        contentBody.innerHTML = renderLaporan(db);
        setupReveal();
        return;
      }

      // PEMINJAM
      if (active === "AJU" && user.role === "PEMINJAM") {
        pageTitle.textContent = "Ajukan Peminjaman";
        contentBody.innerHTML = renderAjukan(db);
        setupReveal();

        const d = new Date();
        const yyyy = d.getFullYear();
        const mm = String(d.getMonth() + 1).padStart(2, "0");
        const dd = String(d.getDate()).padStart(2, "0");
        const today = `${yyyy}-${mm}-${dd}`;
        const pin = document.getElementById("pTglPinjam");
        const kem = document.getElementById("pTglKembali");
        if (pin && !pin.value) pin.value = today;
        if (kem && !kem.value) kem.value = today;

        document.getElementById("btnAjukan").addEventListener("click", () => {
          const db2 = getDB();
          const alatId = document.getElementById("pAlat").value;
          const jumlah = Number(document.getElementById("pJumlah").value);
          const t1 = document.getElementById("pTglPinjam").value;
          const t2 = document.getElementById("pTglKembali").value;
          const ket = document.getElementById("pKet").value.trim();

          const alat = db2.alat.find(a => a.id === alatId);
          if (!alat) return toast("Gagal", "Alat tidak ditemukan");
          if (Number.isNaN(jumlah) || jumlah <= 0) return toast("Gagal", "Jumlah tidak valid");
          if (!t1 || !t2) return toast("Gagal", "Tanggal pinjam & kembali wajib");
          if (new Date(t2) < new Date(t1)) return toast("Gagal", "Tanggal kembali harus >= tanggal pinjam");
          if (alat.stok < jumlah) return toast("Gagal", "Stok tidak mencukupi");

          const tanggalPinjamReal = nowISO();
          const tanggalKembaliRencanaReal = dateOnlyToISO(t2, 23, 59, 0);

          db2.peminjaman.unshift({
            id: uid("PJM"),
            peminjamId: user.id,
            alatId,
            jumlah,
            tanggalPinjam: tanggalPinjamReal,
            tanggalKembaliRencana: tanggalKembaliRencanaReal,
            tanggalKembaliAktual: null,
            status: "DIAJUKAN",
            catatan: ket,
            diprosesOleh: null,
            diprosesWaktu: null,
            dikonfirmasiOleh: null,
            dikonfirmasiWaktu: null,
            pengembalian: null,
            denda: null
          });

          setDB(db2);
          addLog(`Ajukan peminjaman ${alat.nama} (${jumlah})`);
          toast("Berhasil", "Pengajuan dibuat");
          setPage("STATUS");
        });

        return;
      }

      if (active === "STATUS" && user.role === "PEMINJAM") {
        pageTitle.textContent = "Status Peminjaman";
        contentBody.innerHTML = renderStatus(db, user);
        setupReveal();

        contentBody.querySelectorAll("button[data-act='goReturnForm']").forEach(btn => {
          btn.addEventListener("click", () => {
            setPage("KEMBALIKAN_SAYA");
            setTimeout(() => {
              const sel = document.getElementById("retPeminjamanId");
              if (sel) sel.value = btn.dataset.id;
            }, 50);
          });
        });

        return;
      }

      if (active === "KEMBALIKAN_SAYA" && user.role === "PEMINJAM") {
        pageTitle.textContent = "Pengembalian Saya";
        contentBody.innerHTML = renderPengembalianSaya(db, user);
        setupReveal();

        const tgl = document.getElementById("retTanggal");
        if (tgl) {
          const d = new Date();
          const yyyy = d.getFullYear();
          const mm = String(d.getMonth() + 1).padStart(2, "0");
          const dd = String(d.getDate()).padStart(2, "0");
          tgl.value = `${yyyy}-${mm}-${dd}`;
        }

        const btn = document.getElementById("btnSubmitReturn");
        btn?.addEventListener("click", async () => {
          const sel = document.getElementById("retPeminjamanId");
          const tgl2 = document.getElementById("retTanggal");
          const kon = document.getElementById("retKondisi");
          const cat = document.getElementById("retCatatan");
          const buk = document.getElementById("retBukti");

          const pid = sel.value;
          if (!pid) return toast("Gagal", "Pilih transaksi yang akan dikembalikan");
          if (!tgl2.value) return toast("Gagal", "Tanggal pengembalian wajib diisi");

          const db2 = getDB();
          const p = db2.peminjaman.find(x => x.id === pid && x.peminjamId === user.id);
          if (!p) return toast("Gagal", "Transaksi tidak ditemukan");
          if (p.status !== "DISETUJUI") return toast("Gagal", "Hanya transaksi DISETUJUI yang bisa dikembalikan");

          const file = buk?.files?.[0] || null;
          const buktiDataUrl = await fileToDataUrl(file);

          p.status = "MENUNGGU_KONFIRMASI";
          p.tanggalKembaliAktual = nowISO();
          p.pengembalian = {
            dipilihTanggal: tgl2.value,
            kondisiBarang: kon.value,
            catatan: cat.value.trim(),
            bukti: buktiDataUrl,
            diajukanPada: nowISO()
          };

          setDB(db2);
          addLog(`Ajukan pengembalian ${pid}`);
          toast("Berhasil", "Pengembalian diajukan. Menunggu konfirmasi.");
          setPage("KEMBALIKAN_SAYA");
        });

        return;
      }

      pageTitle.textContent = "Tidak tersedia";
      contentBody.innerHTML = `<p class="muted">Menu ini tidak tersedia untuk role kamu.</p>`;
    }

    btnLogout.addEventListener("click", () => {
      doLogout();
      toast("Info", "Logout sukses");
      window.location.href = "login.html";
    });
    btnPrint.addEventListener("click", () => window.print());

    renderMenu();
    renderPage();
  }

  return {
    initCommon,
    guardAuth,
    guardGuest,
    bindLoginPage,
    bindRegisterPage,
    mountDashboard
  };
})();