const STORAGE_KEY = "memorytrail_app_v1";
const SHARE_PREFIX = "#tour=";

const app = document.getElementById("app");
const modalRoot = document.getElementById("modal-root");
const importInput = document.getElementById("json-import-input");

document.getElementById("nav-home").addEventListener("click", renderHome);
document.getElementById("nav-tours").addEventListener("click", renderTours);
document.getElementById("nav-new").addEventListener("click", () => renderEditor());
importInput.addEventListener("change", importTourFromFile);

let tours = readTours();
let editor = null;

handleSharedTour();
renderHome();

function readTours(){
  try{
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  }catch(error){
    console.error(error);
    return [];
  }
}

function writeTours(){
  localStorage.setItem(STORAGE_KEY, JSON.stringify(tours));
}

function tourId(){
  return Math.random().toString(36).slice(2, 10);
}

function escapeHtml(value = ""){
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function deepClone(value){
  return JSON.parse(JSON.stringify(value));
}

function fileToDataURL(file){
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function metersBetween(aLat, aLng, bLat, bLng){
  const R = 6371000;
  const toRad = deg => deg * Math.PI / 180;
  const dLat = toRad(bLat - aLat);
  const dLng = toRad(bLng - aLng);
  const value = Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(value), Math.sqrt(1 - value));
}

function resetEditor(){
  if(editor?.map){
    editor.map.remove();
  }
  editor = {
    map: null,
    markers: null,
    polyline: null,
    mode: "create",
    tourIndex: null,
    tourId: null,
    name: "",
    defaultRadius: 50,
    steps: [],
    pendingLatLng: null
  };
}

function renderHome(){
  destroyMapIfNeeded();
  app.innerHTML = `
    <div class="grid cols-2">
      <section class="card">
        <h2 class="section-title">En ordentlig versjon av MemoryTrail</h2>
        <p>Lag ruter på kartet, trykk på et sted og fyll inn <strong>Hva skjer her?</strong> med historie, bilde og video. Når turen spilles må man være nær stedet for å låse opp historien.</p>
        <div class="btn-row">
          <button class="btn btn-primary" id="home-create-btn">Lag ny tur</button>
          <button class="btn btn-soft" id="home-tours-btn">Mine turer</button>
        </div>
      </section>

      <section class="card">
        <h3>Dette virker i denne versjonen</h3>
        <div class="stop-list">
          <div class="stop-item">🗺️ Karteditor med stopp og rute</div>
          <div class="stop-item">📷 Bilde direkte fra mobil eller galleri</div>
          <div class="stop-item">🎥 Video direkte fra mobil eller galleri</div>
          <div class="stop-item">✏️ Rediger, slett og flytt stopp</div>
          <div class="stop-item">📍 GPS unlock på 30 / 50 / 100 meter</div>
          <div class="stop-item">📤 Del tur via lenke eller JSON-fil</div>
        </div>
      </section>
    </div>
  `;
  document.getElementById("home-create-btn").onclick = () => renderEditor();
  document.getElementById("home-tours-btn").onclick = renderTours;
}

function renderTours(){
  destroyMapIfNeeded();

  if(!tours.length){
    app.innerHTML = `
      <section class="card empty-state">
        <h2 class="section-title">Mine turer</h2>
        <p>Du har ingen turer enda.</p>
        <div class="btn-row" style="justify-content:center;">
          <button class="btn btn-primary" id="empty-create-btn">Lag første tur</button>
        </div>
      </section>
    `;
    document.getElementById("empty-create-btn").onclick = () => renderEditor();
    return;
  }

  app.innerHTML = `
    <section class="card">
      <h2 class="section-title">Mine turer</h2>
      <div class="stop-list">
        ${tours.map((tour, index) => `
          <div class="stop-item tour-card">
            <div>
              <strong>${escapeHtml(tour.name)}</strong><br>
              <span class="small">${tour.steps.length} stopp • ${tour.defaultRadius || 50} m standard-unlock</span>
            </div>
            <div class="btn-row">
              <button class="btn btn-primary" data-action="play" data-index="${index}">Spill</button>
              <button class="btn btn-soft" data-action="edit" data-index="${index}">Rediger</button>
              <button class="btn btn-soft" data-action="share" data-index="${index}">Send</button>
              <button class="btn btn-soft" data-action="export" data-index="${index}">JSON</button>
              <button class="btn btn-danger" data-action="delete" data-index="${index}">Slett</button>
            </div>
          </div>
        `).join("")}
      </div>
    </section>
  `;

  app.querySelectorAll("[data-action]").forEach(button => {
    button.onclick = () => {
      const index = Number(button.dataset.index);
      const action = button.dataset.action;
      if(action === "play") renderPlay(index);
      if(action === "edit") renderEditor(index);
      if(action === "share") renderShare(index);
      if(action === "export") exportTour(index);
      if(action === "delete") deleteTour(index);
    };
  });
}

function renderEditor(editIndex = null){
  resetEditor();

  if(editIndex !== null){
    const currentTour = deepClone(tours[editIndex]);
    editor.mode = "edit";
    editor.tourIndex = editIndex;
    editor.tourId = currentTour.id;
    editor.name = currentTour.name;
    editor.defaultRadius = currentTour.defaultRadius || 50;
    editor.steps = currentTour.steps || [];
  }

  app.innerHTML = `
    <div class="grid cols-2">
      <section class="card">
        <h2 class="section-title">${editIndex === null ? "Lag ny tur" : "Rediger tur"}</h2>

        <label for="tour-name-input">Navn på tur</label>
        <input id="tour-name-input" placeholder="F.eks. Date med Therese eller bursdag Madeleine" value="${escapeHtml(editor.name)}">

        <label for="tour-default-radius">Standard GPS-radius</label>
        <select id="tour-default-radius">
          <option value="30">30 meter</option>
          <option value="50">50 meter</option>
          <option value="100">100 meter</option>
        </select>

        <div id="editor-map"></div>
        <p class="small">Klikk på kartet for å legge til stopp. Da får du opp <strong>Hva skjer her?</strong> med historie, bilde og video.</p>

        <div class="btn-row">
          <button class="btn btn-primary" id="save-tour-btn">${editIndex === null ? "Lagre tur" : "Lagre endringer"}</button>
          <button class="btn btn-soft" id="cancel-editor-btn">Tilbake</button>
        </div>
      </section>

      <section class="card">
        <h3>Stopp i turen</h3>
        <div id="stop-list" class="stop-list"></div>
      </section>
    </div>
  `;

  document.getElementById("tour-default-radius").value = String(editor.defaultRadius);
  document.getElementById("save-tour-btn").onclick = saveEditedTour;
  document.getElementById("cancel-editor-btn").onclick = renderTours;

  initEditorMap();
  renderStopList();
}

function initEditorMap(){
  editor.map = L.map("editor-map").setView([60.39, 5.32], 13);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: "&copy; OpenStreetMap"
  }).addTo(editor.map);

  editor.markers = L.layerGroup().addTo(editor.map);
  redrawEditorMap();

  if(editor.steps.length){
    const bounds = L.latLngBounds(editor.steps.map(step => [step.lat, step.lng]));
    editor.map.fitBounds(bounds.pad(0.18));
  }

  editor.map.on("click", event => {
    editor.pendingLatLng = event.latlng;
    openStepModal();
  });
}

function redrawEditorMap(){
  if(!editor.map || !editor.markers) return;
  editor.markers.clearLayers();

  const latlngs = [];
  editor.steps.forEach((step, index) => {
    const marker = L.marker([step.lat, step.lng]).addTo(editor.markers);
    marker.bindTooltip(`${index + 1}. ${step.title}`);
    latlngs.push([step.lat, step.lng]);
  });

  if(editor.polyline){
    editor.map.removeLayer(editor.polyline);
    editor.polyline = null;
  }

  if(latlngs.length > 1){
    editor.polyline = L.polyline(latlngs, {
      color: "#d97b31",
      weight: 4,
      opacity: 0.8
    }).addTo(editor.map);
  }
}

function renderStopList(){
  const stopList = document.getElementById("stop-list");
  if(!stopList) return;

  if(!editor.steps.length){
    stopList.innerHTML = `
      <div class="stop-item">
        <span class="small">Ingen stopp enda. Klikk på kartet for å legge til første stopp.</span>
      </div>
    `;
    return;
  }

  stopList.innerHTML = editor.steps.map((step, index) => `
    <div class="stop-item">
      <div class="stop-top">
        <div>
          <div class="inline-title">
            <span class="stop-index">${index + 1}</span>
            <div>
              <strong>${escapeHtml(step.title)}</strong><br>
              <span class="small">${escapeHtml(step.story || "")}</span>
            </div>
          </div>
        </div>
        <span class="badge">${step.unlockRadius || editor.defaultRadius || 50} m</span>
      </div>

      ${(step.image || step.video) ? `
        <div class="media-preview">
          ${step.image ? `<img src="${step.image}" alt="">` : ""}
          ${step.video ? `<video src="${step.video}" controls playsinline></video>` : ""}
        </div>
      ` : ""}

      <div class="btn-row">
        <button class="btn btn-soft" data-step-action="up" data-index="${index}">Opp</button>
        <button class="btn btn-soft" data-step-action="down" data-index="${index}">Ned</button>
        <button class="btn btn-soft" data-step-action="edit" data-index="${index}">Rediger</button>
        <button class="btn btn-danger" data-step-action="delete" data-index="${index}">Slett</button>
      </div>
    </div>
  `).join("");

  stopList.querySelectorAll("[data-step-action]").forEach(button => {
    button.onclick = () => {
      const index = Number(button.dataset.index);
      const action = button.dataset.stepAction;

      if(action === "up" && index > 0){
        [editor.steps[index - 1], editor.steps[index]] = [editor.steps[index], editor.steps[index - 1]];
      }
      if(action === "down" && index < editor.steps.length - 1){
        [editor.steps[index], editor.steps[index + 1]] = [editor.steps[index + 1], editor.steps[index]];
      }
      if(action === "delete"){
        editor.steps.splice(index, 1);
      }
      if(action === "edit"){
        const step = editor.steps[index];
        editor.pendingLatLng = { lat: step.lat, lng: step.lng };
        openStepModal(step, index);
        return;
      }

      redrawEditorMap();
      renderStopList();
    };
  });
}

function closeModal(){
  modalRoot.innerHTML = "";
}

function openStepModal(existingStep = null, existingIndex = null){
  const step = existingStep || {
    id: tourId(),
    title: "",
    story: "",
    image: "",
    video: "",
    unlockRadius: Number(document.getElementById("tour-default-radius")?.value || editor.defaultRadius || 50)
  };

  modalRoot.innerHTML = `
    <div class="modal-backdrop">
      <div class="modal">
        <h3>Hva skjer her?</h3>
        <p class="small">Legg inn det som skjer på dette stoppet.</p>

        <label for="step-title-input">Navn på stopp</label>
        <input id="step-title-input" placeholder="F.eks. Parken" value="${escapeHtml(step.title)}">

        <label for="step-story-input">Historie / hint</label>
        <textarea id="step-story-input" placeholder="Hva skjer her?">${escapeHtml(step.story)}</textarea>

        <div class="two-col">
          <div>
            <label for="step-image-input">Bilde</label>
            <input id="step-image-input" type="file" accept="image/*" capture="environment">
            <div id="step-image-preview" class="media-preview">
              ${step.image ? `<img src="${step.image}" alt="">` : `<div class="small">Ingen bilde valgt</div>`}
            </div>
          </div>

          <div>
            <label for="step-video-input">Video</label>
            <input id="step-video-input" type="file" accept="video/*" capture="environment">
            <div id="step-video-preview" class="media-preview">
              ${step.video ? `<video src="${step.video}" controls playsinline></video>` : `<div class="small">Ingen video valgt</div>`}
            </div>
          </div>
        </div>

        <label for="step-radius-select">GPS-radius for dette stoppet</label>
        <select id="step-radius-select">
          <option value="30">30 meter</option>
          <option value="50">50 meter</option>
          <option value="100">100 meter</option>
        </select>

        <div class="btn-row">
          <button class="btn btn-primary" id="save-step-btn">Lagre stopp</button>
          <button class="btn btn-soft" id="cancel-step-btn">Avbryt</button>
        </div>
      </div>
    </div>
  `;

  document.getElementById("step-radius-select").value = String(step.unlockRadius || editor.defaultRadius || 50);

  let imageData = step.image || "";
  let videoData = step.video || "";

  document.getElementById("step-image-input").addEventListener("change", async event => {
    const file = event.target.files?.[0];
    if(!file) return;
    imageData = await fileToDataURL(file);
    document.getElementById("step-image-preview").innerHTML = `<img src="${imageData}" alt="">`;
  });

  document.getElementById("step-video-input").addEventListener("change", async event => {
    const file = event.target.files?.[0];
    if(!file) return;
    videoData = await fileToDataURL(file);
    document.getElementById("step-video-preview").innerHTML = `<video src="${videoData}" controls playsinline></video>`;
  });

  document.getElementById("cancel-step-btn").onclick = closeModal;
  document.getElementById("save-step-btn").onclick = () => {
    const title = document.getElementById("step-title-input").value.trim();
    const story = document.getElementById("step-story-input").value.trim();
    const unlockRadius = Number(document.getElementById("step-radius-select").value || editor.defaultRadius || 50);

    if(!title){
      alert("Skriv navn på stopp");
      return;
    }
    if(!editor.pendingLatLng){
      alert("Fant ikke posisjonen til stoppet.");
      return;
    }

    const payload = {
      id: step.id || tourId(),
      title,
      story,
      image: imageData,
      video: videoData,
      lat: editor.pendingLatLng.lat,
      lng: editor.pendingLatLng.lng,
      unlockRadius
    };

    if(existingIndex !== null){
      editor.steps[existingIndex] = payload;
    }else{
      editor.steps.push(payload);
    }

    redrawEditorMap();
    renderStopList();
    closeModal();
  };
}

function saveEditedTour(){
  const name = document.getElementById("tour-name-input").value.trim();
  const defaultRadius = Number(document.getElementById("tour-default-radius").value || 50);

  if(!name){
    alert("Skriv navn på tur");
    return;
  }
  if(!editor.steps.length){
    alert("Legg til minst ett stopp");
    return;
  }

  const payload = {
    id: editor.tourId || tourId(),
    name,
    defaultRadius,
    steps: editor.steps.map(step => ({
      ...step,
      unlockRadius: step.unlockRadius || defaultRadius
    })),
    updatedAt: Date.now()
  };

  if(editor.mode === "edit" && editor.tourIndex !== null){
    tours[editor.tourIndex] = payload;
  }else{
    tours.unshift(payload);
  }

  writeTours();
  renderTours();
}

function destroyMapIfNeeded(){
  if(editor?.map){
    editor.map.remove();
    editor.map = null;
  }
}

function renderPlay(index){
  destroyMapIfNeeded();
  const tour = tours[index];
  if(!tour || !tour.steps?.length) return;

  app.innerHTML = `
    <div class="grid cols-2">
      <section class="card">
        <div class="progress">
          <div class="progress-bar"><div id="progress-fill" style="width:0%"></div></div>
          <span id="progress-text" class="small"></span>
        </div>
        <h2 class="section-title">${escapeHtml(tour.name)}</h2>
        <div id="play-panel"></div>
      </section>

      <section class="card">
        <div id="play-map"></div>
      </section>
    </div>
  `;

  const playMap = L.map("play-map").setView([tour.steps[0].lat, tour.steps[0].lng], 15);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: "&copy; OpenStreetMap"
  }).addTo(playMap);

  const route = L.polyline(tour.steps.map(step => [step.lat, step.lng]), {
    color: "#d97b31",
    weight: 4,
    opacity: 0.8
  }).addTo(playMap);

  const bounds = route.getBounds();
  if(bounds.isValid()){
    playMap.fitBounds(bounds.pad(0.18));
  }

  let activeMarker = null;
  let stepIndex = 0;

  function updateProgress(){
    const current = stepIndex + 1;
    const total = tour.steps.length;
    const pct = Math.round((stepIndex / total) * 100);
    document.getElementById("progress-fill").style.width = `${pct}%`;
    document.getElementById("progress-text").textContent = `${current} / ${total}`;
  }

  function showCurrentStep(){
    updateProgress();
    const step = tour.steps[stepIndex];

    if(activeMarker){
      playMap.removeLayer(activeMarker);
    }
    activeMarker = L.marker([step.lat, step.lng]).addTo(playMap);
    playMap.setView([step.lat, step.lng], 16);

    document.getElementById("play-panel").innerHTML = `
      <div class="card lock-box">
        <div class="badge">Stopp ${stepIndex + 1} av ${tour.steps.length}</div>
        <h3>${escapeHtml(step.title)}</h3>
        <p>Du må være innen <strong>${step.unlockRadius || tour.defaultRadius || 50} meter</strong> for å låse opp historien.</p>
        <div class="btn-row">
          <button class="btn btn-primary" id="unlock-btn">Sjekk om jeg er her</button>
          <button class="btn btn-soft" id="back-to-tours-btn">Tilbake</button>
        </div>
        <p id="geo-status" class="small"></p>
      </div>
      <div id="story-area"></div>
    `;

    document.getElementById("back-to-tours-btn").onclick = renderTours;
    document.getElementById("unlock-btn").onclick = () => unlockCurrentStep(step);
  }

  function unlockCurrentStep(step){
    if(!navigator.geolocation){
      document.getElementById("geo-status").innerHTML = `<span class="error">Telefonen støtter ikke GPS i nettleseren.</span>`;
      return;
    }

    document.getElementById("geo-status").textContent = "Sjekker posisjon …";

    navigator.geolocation.getCurrentPosition(
      position => {
        const meters = metersBetween(
          position.coords.latitude,
          position.coords.longitude,
          step.lat,
          step.lng
        );
        const allowed = step.unlockRadius || tour.defaultRadius || 50;

        if(meters <= allowed){
          document.getElementById("geo-status").innerHTML = `<span class="success">Låst opp. Du er ${Math.round(meters)} meter unna.</span>`;
          revealStory(step);
        }else{
          document.getElementById("geo-status").innerHTML = `<span class="error">Du er ${Math.round(meters)} meter unna. Gå nærmere stedet.</span>`;
        }
      },
      () => {
        document.getElementById("geo-status").innerHTML = `<span class="error">Fikk ikke hentet posisjon. Sjekk at lokasjon er slått på.</span>`;
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  }

  function revealStory(step){
    document.getElementById("story-area").innerHTML = `
      <div class="card">
        <div class="status-chip">✨ Låst opp</div>
        <h3>${escapeHtml(step.title)}</h3>
        <p>${escapeHtml(step.story || "")}</p>
        <div class="media-preview">
          ${step.image ? `<img src="${step.image}" alt="">` : ""}
          ${step.video ? `<video src="${step.video}" controls playsinline></video>` : ""}
        </div>
        <div class="btn-row">
          ${stepIndex < tour.steps.length - 1
            ? `<button class="btn btn-primary" id="next-step-btn">Neste stopp</button>`
            : `<button class="btn btn-success" id="finish-tour-btn">Fullfør tur</button>`}
        </div>
      </div>
    `;

    if(stepIndex < tour.steps.length - 1){
      document.getElementById("next-step-btn").onclick = () => {
        stepIndex += 1;
        showCurrentStep();
      };
    }else{
      document.getElementById("finish-tour-btn").onclick = () => {
        alert("Turen er ferdig.");
        renderTours();
      };
    }
  }

  showCurrentStep();
}

function renderShare(index){
  destroyMapIfNeeded();
  const tour = tours[index];
  if(!tour) return;

  const encoded = encodeURIComponent(btoa(unescape(encodeURIComponent(JSON.stringify(tour)))));
  const link = `${location.origin}${location.pathname}${SHARE_PREFIX}${encoded}`;

  app.innerHTML = `
    <section class="card">
      <h2 class="section-title">Send tur</h2>
      <p>Send denne lenken til noen. Når de åpner den importeres turen automatisk.</p>
      <div class="card link-box">${escapeHtml(link)}</div>
      <div class="btn-row">
        <button class="btn btn-primary" id="copy-link-btn">Kopier lenke</button>
        <button class="btn btn-soft" id="download-json-btn">Last ned JSON</button>
        <button class="btn btn-soft" id="back-share-btn">Tilbake</button>
      </div>
    </section>
  `;

  document.getElementById("copy-link-btn").onclick = async () => {
    try{
      await navigator.clipboard.writeText(link);
      alert("Lenke kopiert.");
    }catch(error){
      alert("Klarte ikke kopiere automatisk. Marker lenken og kopier manuelt.");
    }
  };
  document.getElementById("download-json-btn").onclick = () => exportTour(index);
  document.getElementById("back-share-btn").onclick = renderTours;
}

function exportTour(index){
  const tour = tours[index];
  const blob = new Blob([JSON.stringify(tour, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const downloadLink = document.createElement("a");
  downloadLink.href = url;
  downloadLink.download = `${(tour.name || "memorytrail").replace(/[^\w\-]+/g, "_")}.json`;
  downloadLink.click();
  URL.revokeObjectURL(url);
}

async function importTourFromFile(event){
  const file = event.target.files?.[0];
  event.target.value = "";
  if(!file) return;

  try{
    const text = await file.text();
    const parsed = JSON.parse(text);
    if(!parsed.name || !Array.isArray(parsed.steps)){
      alert("Dette ser ikke ut som en gyldig MemoryTrail-fil.");
      return;
    }
    const exists = tours.some(tour => tour.id && parsed.id && tour.id === parsed.id);
    if(!exists){
      tours.unshift(parsed);
      writeTours();
      alert(`Importerte "${parsed.name}".`);
      renderTours();
    }else{
      alert("Denne turen finnes allerede.");
    }
  }catch(error){
    console.error(error);
    alert("Klarte ikke lese filen.");
  }
}

function deleteTour(index){
  if(!confirm("Slette tur?")) return;
  tours.splice(index, 1);
  writeTours();
  renderTours();
}

function handleSharedTour(){
  if(!location.hash.startsWith(SHARE_PREFIX)) return;

  try{
    const encoded = decodeURIComponent(location.hash.slice(SHARE_PREFIX.length));
    const decoded = decodeURIComponent(escape(atob(encoded)));
    const parsed = JSON.parse(decoded);

    if(parsed?.name && Array.isArray(parsed.steps)){
      const exists = tours.some(tour => tour.id && parsed.id && tour.id === parsed.id);
      if(!exists){
        tours.unshift(parsed);
        writeTours();
        setTimeout(() => alert(`Importerte turen "${parsed.name}".`), 50);
      }
    }
  }catch(error){
    console.error(error);
    setTimeout(() => alert("Klarte ikke importere turen fra lenken."), 50);
  }finally{
    history.replaceState(null, "", location.pathname);
  }
}
