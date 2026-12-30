(() => {
  const DATA_URL = "./data.json";

  const SRC_LABEL = { 1: "문과", 2: "무과", 3: "음사", 4: "문·음 교차", 5: "무·음 교차" };
  const SRC_SHORT = { 1: "文", 2: "武", 3: "蔭", 4: "文蔭", 5: "武蔭" };
  const SRC_COLOR = { 1: "#1f5f8b", 2: "#b83b3b", 3: "#2d6a4f", 4: "#5a4b81", 5: "#9c6615" };
  const TIER_LABEL = {
    1: "1등급 (정승·시중·대제학·문형·시조)",
    2: "2등급 (판서·참판·감사·대장·병사·자헌·가선)",
    3: "3등급 (승지·삼사·옥당·통정·중군)",
    4: "4등급 (낭관·수령·참봉·생진·미기재)"
  };

  const UPPER_CHAIN_IDS = new Set([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18]);
  const MAJOR_HUBS = new Set([
    1,2,3,4,5,6,7,8,9,10,11,13,14,16,17,18,31,32,33,34,35,36,39,40,42,43,44,46,50,53,54,66,68,69,70,
    349,350,351,352,353,354,355,357,358,360,361,378,383,384,385,387,388,394,400,
    440,441,442,443,471,472,473,474,475,476,477,478,491,493,494,495,496,503,504,506,507,516,517,527,538,539,
    559,560,569,574,580,581,582,584
  ]);

  const COL_W = 205;
  const ROW_H = 38;

  // 전역 상태
  const nodeMap = new Map();
  let allNodes = [];
  let appendixList = [];
  let loadedMeta = null;

  const virtualRoot = {
    id: 0, pid: -1, rel: "", hanja: "慶州李氏 統合", hangul: "조선과환보 3편",
    src: 4, role: "문과·무과·음사 연결 전원", page: "40a~48b", tier: 1,
    life: "", note: "문과편·무과편·음사편 혈연 연결 전원 통합 루트",
    children: [], collapsed: false, descCount: 0
  };

  let currentBranch = "all";
  let currentSource = "all";
  let selectedId = null;
  let highlightSet = new Set();
  let pan = { x: 40, y: 40, k: 0.85 };
  let isBochopMode = false;
  let visibleNodes = [];
  let visibleLinks = [];

  // DOM 참조
  const svg = document.getElementById("treeSvg");
  const viewport = document.getElementById("viewport");
  const linksLayer = document.getElementById("linksLayer");
  const nodesLayer = document.getElementById("nodesLayer");
  const tooltip = document.getElementById("tooltip");
  const inspBody = document.getElementById("inspBody");
  const statPill = document.getElementById("statPill");
  const bochopWrap = document.getElementById("bochopWrap");
  const bochopPagesEl = document.getElementById("bochopPages");
  const bochopSummary = document.getElementById("bochopSummary");
  const btnModeBochop = document.getElementById("btnModeBochop");
  const inspector = document.getElementById("inspector");
  const statusOverlay = document.getElementById("statusOverlay");
  const statusTitle = document.getElementById("statusTitle");
  const statusMsg = document.getElementById("statusMsg");
  const fallbackBox = document.getElementById("fallbackBox");
  const localJsonInput = document.getElementById("localJsonInput");

  // ===== 1. JSON 데이터 로드 및 정규화 =====
  function normalizeNode(item) {
    if (Array.isArray(item)) {
      return {
        id: Number(item[0]),
        pid: Number(item[1]),
        rel: item[2] || "",
        hanja: item[3] || "",
        hangul: item[4] || "",
        src: Number(item[5] || 3),
        role: item[6] || "",
        page: item[7] || "",
        tier: Number(item[8] || 4),
        life: item[9] || "",
        note: item[10] || "",
        children: [],
        collapsed: false,
        descCount: 0
      };
    }
    return {
      id: Number(item.id),
      pid: Number(item.pid),
      rel: item.rel || "",
      hanja: item.hanja || "",
      hangul: item.hangul || "",
      src: Number(item.src || 3),
      role: item.role || "",
      page: item.page || "",
      tier: Number(item.tier || 4),
      life: item.life || "",
      note: item.note || "",
      children: [],
      collapsed: false,
      descCount: 0
    };
  }

  function normalizeAppendix(item, idx) {
    if (Array.isArray(item)) {
      return {
        idx: idx + 1,
        seq: Number(item[0]),
        page: item[1] || "",
        hanja: item[2] || "",
        hangul: item[3] || "",
        role: item[4] || "",
        type: item[5] || "normal",
        note: item[6] || ""
      };
    }
    return {
      idx: item.idx || idx + 1,
      seq: Number(item.seq),
      page: item.page || "",
      hanja: item.hanja || "",
      hangul: item.hangul || "",
      role: item.role || "",
      type: item.type || "normal",
      note: item.note || ""
    };
  }

  function hydrateData(json) {
    nodeMap.clear();
    allNodes = [];
    virtualRoot.children = [];
    virtualRoot.descCount = 0;
    nodeMap.set(0, virtualRoot);

    loadedMeta = json.meta || null;
    const rawNodes = json.nodes || [];
    rawNodes.forEach(item => {
      const node = normalizeNode(item);
      nodeMap.set(node.id, node);
      allNodes.push(node);
    });

    const rawApp = json.appendix || json.unconnectedMunAppendix || [];
    appendixList = rawApp.map((item, idx) => normalizeAppendix(item, idx));

    allNodes.forEach(n => {
      const p = nodeMap.get(n.pid) || virtualRoot;
      p.children.push(n);
    });

    function computeDescCount(n) {
      let c = 0;
      for (const ch of n.children) c += 1 + computeDescCount(ch);
      n.descCount = c;
      return c;
    }
    computeDescCount(virtualRoot);

    const cntMun = allNodes.filter(n => n.src === 1 || n.src === 4).length;
    const cntMu = allNodes.filter(n => n.src === 2 || n.src === 5).length;
    const cntBridge = allNodes.filter(n => n.src === 4 || n.src === 5).length;
    statPill.textContent = `연결 ${allNodes.length}명 (문과 ${cntMun} · 무과 ${cntMu} · 가교 ${cntBridge}) + 부록 ${appendixList.length}건`;

    applyCoreCollapse();
    statusOverlay.classList.add("hidden");
    render();
    fitToScreen();
  }

  async function init() {
    try {
      const res = await fetch(DATA_URL, { cache: "no-cache" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      hydrateData(json);
    } catch (err) {
      statusTitle.textContent = "data.json을 자동으로 불러오지 못했습니다";
      statusMsg.innerHTML =
        `GitHub Pages 또는 로컬 웹서버(<code>http://</code>)에서는 자동 실행됩니다.<br>` +
        `PC에서 <code>index.html</code>을 직접 여신 경우 아래 버튼으로 같은 폴더의 <b>data.json</b>을 선택해 주세요.`;
      fallbackBox.style.display = "block";
      statPill.textContent = "data.json 선택 대기";
    }
  }

  localJsonInput.addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const json = JSON.parse(reader.result);
        hydrateData(json);
      } catch {
        alert("유효한 JSON 파일이 아닙니다.");
      }
    };
    reader.readAsText(file, "utf-8");
  });

  // ===== 2. 분파 필터 및 접기 로직 =====
  function isAncestorOf(ancId, targetId) {
    let cur = nodeMap.get(targetId);
    while (cur && cur.id !== 0) {
      if (cur.id === ancId) return true;
      cur = nodeMap.get(cur.pid);
    }
    return false;
  }

  function nodeInBranch(n, branchKey) {
    if (branchKey === "all" || n.id === 0) return true;
    if (branchKey === "root_main") return isAncestorOf(1, n.id);
    if (branchKey === "branch_injeong") return UPPER_CHAIN_IDS.has(n.id) || isAncestorOf(31, n.id);
    if (branchKey === "branch_jin") return UPPER_CHAIN_IDS.has(n.id) || n.id === 31 || isAncestorOf(349, n.id);
    if (branchKey === "branch_segi") return UPPER_CHAIN_IDS.has(n.id) || n.id === 31 || n.id === 349 || isAncestorOf(440, n.id);
    if (branchKey === "branch_indep") return !isAncestorOf(1, n.id);
    return true;
  }

  function applyCoreCollapse() {
    allNodes.forEach(n => { n.collapsed = false; });
    virtualRoot.collapsed = false;
    function walk(n, depth) {
      if (n.id === 0) { n.children.forEach(c => walk(c, 1)); return; }
      if (!MAJOR_HUBS.has(n.id) && n.children.length > 0 && (depth >= 4 || n.descCount >= 5)) {
        n.collapsed = true;
      } else {
        n.children.forEach(c => walk(c, depth + 1));
      }
    }
    walk(virtualRoot, 0);
  }

  // ===== 3. 인터랙티브 가로 계층 트리 렌더러 =====
  function buildLayout() {
    visibleNodes = [];
    visibleLinks = [];
    const root = (currentBranch === "root_main" || currentBranch === "branch_injeong" || currentBranch === "branch_jin" || currentBranch === "branch_segi")
      ? nodeMap.get(1) : virtualRoot;
    if (!root) return;

    let leafRow = 0;
    function layoutRec(node, depth) {
      const allowedChildren = node.children.filter(c => nodeInBranch(c, currentBranch));
      const shownChildren = node.collapsed ? [] : allowedChildren;
      const item = { node, depth, x: depth * COL_W, y: 0, allowedChildCount: allowedChildren.length };
      visibleNodes.push(item);

      if (shownChildren.length === 0) {
        item.y = leafRow * ROW_H;
        leafRow++;
      } else {
        const childItems = shownChildren.map(ch => {
          const ci = layoutRec(ch, depth + 1);
          visibleLinks.push({ source: item, target: ci, rel: ch.rel });
          return ci;
        });
        item.y = (childItems[0].y + childItems[childItems.length - 1].y) / 2;
      }
      return item;
    }
    layoutRec(root, 0);
  }

  function isSourceMatch(n) {
    if (currentSource === "all") return true;
    if (currentSource === "bridge") return n.src === 4 || n.src === 5;
    if (currentSource === "mun") return n.src === 1 || n.src === 4;
    if (currentSource === "mu") return n.src === 2 || n.src === 5;
    if (currentSource === "eum") return n.src === 3 || n.src === 4 || n.src === 5;
    if (currentSource === "tier1") return n.tier === 1;
    return true;
  }

  function isSiblingOrCollateral(rel) {
    return /兄|弟|侄|從孫|旁孫/.test(rel);
  }

  function createSvgEl(tag, attrs = {}) {
    const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    return el;
  }

  function updateTransform() {
    viewport.setAttribute("transform", `translate(${pan.x},${pan.y}) scale(${pan.k})`);
  }

  function render() {
    buildLayout();
    linksLayer.innerHTML = "";
    nodesLayer.innerHTML = "";

    const hasSelection = selectedId !== null;

    for (const lk of visibleLinks) {
      const sx = lk.source.x + 12;
      const sy = lk.source.y;
      const tx = lk.target.x - 14;
      const ty = lk.target.y;
      const mx = (sx + tx) / 2;
      const d = `M ${sx} ${sy} C ${mx} ${sy}, ${mx} ${ty}, ${tx} ${ty}`;

      const inHi = highlightSet.has(lk.source.node.id) && highlightSet.has(lk.target.node.id);
      const dashed = isSiblingOrCollateral(lk.rel);
      linksLayer.appendChild(createSvgEl("path", {
        d, fill: "none",
        stroke: inHi ? "#c97a16" : (dashed ? "#8f9d94" : "#b8b0a0"),
        "stroke-width": inHi ? "2.4" : "1.3",
        "stroke-dasharray": dashed ? "4,3" : "none",
        opacity: hasSelection ? (inHi ? "1" : "0.22") : "0.85"
      }));

      if (lk.rel && lk.rel !== "시조") {
        const lx = sx + (tx - sx) * 0.62;
        const ly = sy + (ty - sy) * 0.62 - 4;
        const txt = createSvgEl("text", {
          x: lx, y: ly, "text-anchor": "middle", "font-size": "9.5",
          fill: inHi ? "#8a4b00" : "#6f6a60",
          "font-weight": inHi ? "700" : "400",
          opacity: hasSelection ? (inHi ? "1" : "0.2") : "0.9"
        });
        txt.textContent = lk.rel;
        linksLayer.appendChild(txt);
      }
    }

    for (const item of visibleNodes) {
      const n = item.node;
      const g = createSvgEl("g", {
        transform: `translate(${item.x},${item.y})`,
        style: "cursor:pointer;"
      });

      const matchSrc = isSourceMatch(n);
      const inHi = highlightSet.has(n.id);
      let opacity = 1;
      if (hasSelection && !inHi) opacity = 0.22;
      else if (!hasSelection && currentSource !== "all" && !matchSrc && n.id !== 0) opacity = 0.22;
      g.setAttribute("opacity", opacity);

      const color = SRC_COLOR[n.src] || "#444";
      const isBridge = n.src === 4 || n.src === 5;
      const isTier1 = n.tier === 1 && n.id !== 0;
      const r = isTier1 ? 10 : (n.tier === 2 ? 8 : 6.8);

      if (isBridge && n.id !== 0) {
        if (n.src === 5) {
          g.appendChild(createSvgEl("polygon", {
            points: `0,${-(r + 4.5)} ${r + 4.5},0 0,${r + 4.5} ${-(r + 4.5)},0`,
            fill: "none", stroke: color, "stroke-width": "1.6", "stroke-dasharray": "2,1.5"
          }));
        } else {
          g.appendChild(createSvgEl("circle", {
            r: r + 3.8, fill: "none", stroke: color, "stroke-width": "1.6"
          }));
        }
      }

      if (selectedId === n.id) {
        g.appendChild(createSvgEl("circle", {
          r: r + 7, fill: "rgba(212,155,39,0.22)", stroke: "#c97a16", "stroke-width": "2"
        }));
      }

      const strokeCol = isTier1 ? "#d49b27" : "#ffffff";
      const strokeW = isTier1 ? "2.6" : "1.5";
      if (n.src === 2 || n.src === 5) {
        const d = r + 1.5;
        g.appendChild(createSvgEl("polygon", {
          points: `0,${-d} ${d},0 0,${d} ${-d},0`,
          fill: color, stroke: strokeCol, "stroke-width": strokeW
        }));
      } else if (n.src === 3) {
        const s = r * 1.65;
        g.appendChild(createSvgEl("rect", {
          x: -s / 2, y: -s / 2, width: s, height: s, rx: 3,
          fill: color, stroke: strokeCol, "stroke-width": strokeW
        }));
      } else {
        g.appendChild(createSvgEl("circle", {
          r, fill: color, stroke: strokeCol, "stroke-width": strokeW
        }));
      }

      const label = createSvgEl("text", {
        x: r + 7, y: -1, "font-size": isTier1 ? "12.5" : "11.5",
        "font-weight": (isTier1 || selectedId === n.id) ? "700" : "600",
        fill: "#1f2421"
      });
      label.textContent = `${n.hanja} ${n.hangul}`;
      g.appendChild(label);

      const shortRole = n.role.length > 14 ? n.role.slice(0, 14) + "…" : n.role;
      const sub = createSvgEl("text", {
        x: r + 7, y: 11, "font-size": "9.5", fill: "#676c68"
      });
      sub.textContent = shortRole + (n.life ? ` (${n.life})` : "");
      g.appendChild(sub);

      if (item.allowedChildCount > 0 && n.id !== 0) {
        const btnX = -r - 12;
        const btnG = createSvgEl("g", {
          transform: `translate(${btnX}, 0)`,
          style: "cursor:pointer;"
        });
        const collapsed = n.collapsed;
        const badgeW = collapsed ? 28 : 16;
        btnG.appendChild(createSvgEl("rect", {
          x: -badgeW / 2, y: -8, width: badgeW, height: 16, rx: 8,
          fill: collapsed ? "#2c4251" : "#f0ede6",
          stroke: collapsed ? "#1e2933" : "#b8b0a0",
          "stroke-width": "1"
        }));
        const bTxt = createSvgEl("text", {
          x: 0, y: 3.5, "text-anchor": "middle", "font-size": "9.5", "font-weight": "700",
          fill: collapsed ? "#fff" : "#4a453b"
        });
        bTxt.textContent = collapsed ? `+${n.descCount}` : "−";
        btnG.appendChild(bTxt);
        btnG.addEventListener("click", (e) => {
          e.stopPropagation();
          n.collapsed = !n.collapsed;
          render();
        });
        g.appendChild(btnG);
      }

      g.addEventListener("mouseenter", () => {
        tooltip.style.display = "block";
        tooltip.innerHTML = `
          <div><b>${n.hanja} (${n.hangul})</b> · ${SRC_LABEL[n.src]}</div>
          <div>${n.role || "관직 미기재"}${n.life ? " · " + n.life : ""}</div>
          <div style="color:#c9d3dc;font-size:11px;">수록면: ${n.page} ${n.descCount ? `· 하위 ${n.descCount}명` : ""}</div>
        `;
      });
      g.addEventListener("mousemove", (e) => {
        tooltip.style.left = Math.min(window.innerWidth - 270, e.clientX + 14) + "px";
        tooltip.style.top = Math.min(window.innerHeight - 90, e.clientY + 14) + "px";
      });
      g.addEventListener("mouseleave", () => { tooltip.style.display = "none"; });
      g.addEventListener("click", (e) => {
        e.stopPropagation();
        selectNode(n.id, false);
      });
      g.addEventListener("dblclick", (e) => {
        e.stopPropagation();
        if (item.allowedChildCount > 0) {
          n.collapsed = !n.collapsed;
          render();
        }
      });

      nodesLayer.appendChild(g);
    }
    updateTransform();
  }

  function selectNode(id, centerOnNode = false) {
    selectedId = id;
    highlightSet.clear();
    const target = nodeMap.get(id);
    if (!target) { render(); return; }

    let cur = target;
    const ancestors = [];
    while (cur) {
      highlightSet.add(cur.id);
      if (cur.id !== 0) ancestors.unshift(cur);
      cur = nodeMap.get(cur.pid);
    }
    function addDesc(n) {
      highlightSet.add(n.id);
      n.children.forEach(addDesc);
    }
    addDesc(target);

    render();

    if (centerOnNode) {
      const found = visibleNodes.find(v => v.node.id === id);
      if (found) {
        const rect = document.getElementById("canvasWrap").getBoundingClientRect();
        pan.k = Math.max(pan.k, 0.95);
        pan.x = rect.width * 0.42 - found.x * pan.k;
        pan.y = rect.height * 0.5 - found.y * pan.k;
        updateTransform();
      }
    }

    const parentNode = nodeMap.get(target.pid);
    const crumbsHtml = ancestors.map(a =>
      `<span class="crumb" data-id="${a.id}">${a.hanja}(${a.hangul})</span>`
    ).join(" › ");

    const childrenHtml = target.children.length
      ? `<ul class="rel-list">${target.children.map(c =>
          `<li data-id="${c.id}"><span><b>${c.hanja}</b> ${c.hangul} <span style="color:#666">(${c.role || "-"})</span></span><span class="rel-tag">${c.rel}</span></li>`
        ).join("")}</ul>`
      : `<div style="color:var(--muted);font-size:12px;">직결 하위 수록 인물 없음</div>`;

    inspBody.innerHTML = `
      <div style="margin-bottom:6px;">
        <span class="badge b-${target.src}">${SRC_LABEL[target.src]}</span>
        ${target.tier === 1 ? `<span class="badge b-tier">1등급 핵심</span>` : ""}
      </div>
      <h3 style="margin:4px 0 2px;font-size:18px;">${target.hanja} <span style="font-weight:400;color:#555;font-size:14px;">(${target.hangul})</span></h3>
      <div class="meta-grid">
        <div class="meta-k">관직·호</div><div>${target.role || "미기재"}</div>
        <div class="meta-k">위계 등급</div><div>${TIER_LABEL[target.tier]}</div>
        <div class="meta-k">수록 면수</div><div>${target.page} (ID #${target.id})</div>
        <div class="meta-k">생몰년</div><div>${target.life || "원문 미기재"}</div>
        <div class="meta-k">상위 연결</div><div>${parentNode && parentNode.id !== 0 ? `${parentNode.hanja}(${parentNode.hangul})의 <b>${target.rel}</b>` : target.rel || "기점 인물"}</div>
        <div class="meta-k">하위 규모</div><div>직결 ${target.children.length}명 / 전체 후손 ${target.descCount}명</div>
      </div>
      ${target.note ? `<div class="note-box"><b>XML 고증 메모:</b> ${target.note}</div>` : ""}
      <div style="font-weight:700;font-size:12px;margin-top:10px;">선조 직계 경로 (${ancestors.length}대)</div>
      <div class="crumb-wrap">${crumbsHtml}</div>
      <div style="font-weight:700;font-size:12px;margin-top:8px;">직결 하위·형제 친족 (${target.children.length}명)</div>
      ${childrenHtml}
    `;

    inspBody.querySelectorAll("[data-id]").forEach(el => {
      el.addEventListener("click", () => {
        focusNodeById(Number(el.getAttribute("data-id")));
      });
    });
  }

  function focusNodeById(id) {
    const n = nodeMap.get(id);
    if (!n) return;
    if (isBochopMode) toggleBochopMode(false);
    if (!nodeInBranch(n, currentBranch)) {
      currentBranch = "all";
      document.getElementById("branchSelect").value = "all";
    }
    let p = nodeMap.get(n.pid);
    while (p) {
      p.collapsed = false;
      p = nodeMap.get(p.pid);
    }
    inspector.classList.remove("collapsed");
    selectNode(id, true);
  }

  function fitToScreen() {
    if (!visibleNodes.length) return;
    const xs = visibleNodes.map(v => v.x);
    const ys = visibleNodes.map(v => v.y);
    const minX = Math.min(...xs) - 40, maxX = Math.max(...xs) + 210;
    const minY = Math.min(...ys) - 40, maxY = Math.max(...ys) + 40;
    const rect = document.getElementById("canvasWrap").getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const scaleX = rect.width / Math.max(1, maxX - minX);
    const scaleY = rect.height / Math.max(1, maxY - minY);
    pan.k = Math.min(1.1, Math.max(0.18, Math.min(scaleX, scaleY) * 0.92));
    pan.x = (rect.width - (maxX - minX) * pan.k) / 2 - minX * pan.k;
    pan.y = (rect.height - (maxY - minY) * pan.k) / 2 - minY * pan.k;
    updateTransform();
  }

  // ===== 4. 전통 세로 족보(보첩) + 미연결 부록 A4 엔진 =====
  function buildGenGroups(branchKey) {
    const siblingRe = /^(兄|弟|從弟)$/;

    function attach(rawNode, sameGenList, refName) {
      const gNode = {
        id: rawNode.id,
        raw: rawNode,
        relLabel: refName ? `${refName} ${rawNode.rel}` : rawNode.rel,
        genChildren: []
      };
      sameGenList.push(gNode);

      const kids = rawNode.children.filter(c => nodeInBranch(c, branchKey));
      for (const k of kids) {
        if (siblingRe.test(k.rel)) {
          attach(k, sameGenList, rawNode.hanja);
        } else {
          attach(k, gNode.genChildren, "");
        }
      }
    }

    const topRoots = (branchKey === "root_main" || branchKey === "branch_injeong" || branchKey === "branch_jin" || branchKey === "branch_segi")
      ? [nodeMap.get(1)].filter(Boolean)
      : virtualRoot.children.filter(c => nodeInBranch(c, branchKey));

    return topRoots.map(r => {
      const row0 = [];
      attach(r, row0, "");
      return { title: `${r.hanja}(${r.hangul}) 계통`, roots: row0 };
    });
  }

  function paginateBochop(branchKey, tiers, maxCols) {
    const groups = buildGenGroups(branchKey);
    const pages = [];

    for (const grp of groups) {
      const queue = [{ roots: grp.roots, genStart: 1, fromPage: null, originRef: null }];

      while (queue.length > 0) {
        const task = queue.shift();
        const cols = [];
        const contRefs = [];

        function collectCols(node, depth, path) {
          const nextPath = [...path, node];
          if (depth === tiers - 1) {
            const refObj = node.genChildren.length > 0 ? { node, toPage: null } : null;
            if (refObj) contRefs.push(refObj);
            cols.push({ path: nextPath, contRef: refObj });
            return;
          }
          if (node.genChildren.length === 0) {
            const padded = [...nextPath];
            while (padded.length < tiers) padded.push(null);
            cols.push({ path: padded, contRef: null });
          } else {
            for (const ch of node.genChildren) {
              collectCols(ch, depth + 1, nextPath);
            }
          }
        }

        for (const r of task.roots) collectCols(r, 0, []);

        const firstPageNo = pages.length + 1;
        if (task.originRef) task.originRef.toPage = firstPageNo;

        for (let i = 0; i < cols.length; i += maxCols) {
          pages.push({
            pageNo: pages.length + 1,
            title: grp.title,
            genStart: task.genStart,
            fromPage: i === 0 ? task.fromPage : null,
            isHorizontalCont: i > 0,
            cols: cols.slice(i, i + maxCols)
          });
        }

        for (const cr of contRefs) {
          const srcPage = pages.find(p => p.cols.some(c => c.contRef === cr));
          queue.push({
            roots: [cr.node],
            genStart: task.genStart + tiers - 1,
            fromPage: srcPage ? srcPage.pageNo : firstPageNo,
            originRef: cr
          });
        }
      }
    }
    return pages;
  }

  function buildAppendixChunks(orient) {
    const perPage = orient === "landscape" ? 14 : 20;
    const chunks = [];
    for (let i = 0; i < appendixList.length; i += perPage) {
      chunks.push(appendixList.slice(i, i + perPage));
    }
    return chunks;
  }

  function renderAppendixPagesHtml(chunks, startPageNo, totalPages, orient, showHangul) {
    return chunks.map((rows, chunkIdx) => {
      const pageNo = startPageNo + chunkIdx;
      const trHtml = rows.map(item => {
        let pill = "";
        if (item.type === "img") pill = `<span class="app-pill img-char">신출한자</span>`;
        else if (item.type === "linked") pill = `<span class="app-pill linked">음사연결</span>`;
        else if (item.type === "missing") pill = `<span class="app-pill missing">선조미수록</span>`;

        return `
          <tr>
            <td class="app-center">${item.idx}</td>
            <td class="app-center">${item.page} (#${item.seq})</td>
            <td class="app-center app-hanja">${item.hanja}</td>
            ${showHangul ? `<td class="app-center app-hangul">${item.hangul}</td>` : ""}
            <td>${item.role}</td>
            <td class="app-note">${pill}${item.note}</td>
          </tr>`;
      }).join("");

      const introHtml = chunkIdx === 0 ? `
        <div class="appendix-intro">
          <b>凡例(범례):</b> 장서각 『조선과환보』 경주이씨 문과편(ARC_B9D^24_001_0012, 40a~42a면) 총 164건 중 원문 주석에 혈연 관계가 기재되지 않았거나(38건), 선조가 본문에 미수록된 항목(1건: 鋼), 유니코드 미배당 신출 이미지 한자(1건: #100 604C249E3) 등 총 ${appendixList.length}건을 수록 순번대로 정리하였다. 이 중 #81 端章은 음사편(44b)을 통해 본문 세계도에 편입되었음을 병기하였다.
        </div>` : "";

      return `
        <section class="bochop-page ${orient}" id="bochop-p-${pageNo}">
          <div class="bochop-frame">
            <div class="bochop-inner">
              <div class="bochop-header">
                <span class="bh-page">第 ${pageNo} 面 / 全 ${totalPages} 面</span>
                <span class="bh-center">附錄 — 慶州李氏 文科篇 未連結 收錄者 一覽 (${chunkIdx + 1}/${chunks.length})</span>
                <span>총 ${appendixList.length}건 (40a~42a면)</span>
              </div>
              ${introHtml}
              <table class="appendix-table">
                <thead>
                  <tr>
                    <th style="width:36px;">연번</th>
                    <th style="width:78px;">수록면·순번</th>
                    <th style="width:94px;">성명(한자)</th>
                    ${showHangul ? `<th style="width:78px;">한글 독음</th>` : ""}
                    <th style="width:135px;">관직·이명·주석</th>
                    <th>고증 및 비고</th>
                  </tr>
                </thead>
                <tbody>${trHtml}</tbody>
              </table>
            </div>
          </div>
        </section>`;
    });
  }

  function renderBochop() {
    const tiers = Number(document.getElementById("bochopTiers").value);
    const orient = document.getElementById("bochopOrient").value;
    const showHangul = document.getElementById("bochopHangul").checked;
    const showRole = document.getElementById("bochopRole").checked;
    const showAppendix = document.getElementById("bochopAppendix").checked;
    const maxCols = orient === "landscape" ? 18 : 12;

    let styleEl = document.getElementById("dynamicPrintPage");
    if (!styleEl) {
      styleEl = document.createElement("style");
      styleEl.id = "dynamicPrintPage";
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = `@media print { @page { size: A4 ${orient}; margin: 10mm; } }`;

    const pages = paginateBochop(currentBranch, tiers, maxCols);
    const appendixChunks = showAppendix ? buildAppendixChunks(orient) : [];
    const totalPages = pages.length + appendixChunks.length;

    bochopSummary.textContent = showAppendix
      ? `총 ${totalPages}면 (세계도 ${pages.length}면 + 부록 ${appendixChunks.length}면 · A4 ${orient === "landscape" ? "가로" : "세로"})`
      : `총 ${pages.length}면 (A4 ${orient === "landscape" ? "가로" : "세로"} · ${tiers}단 횡간)`;

    const htmlParts = pages.map(pg => {
      const colCount = pg.cols.length;
      let rowsHtml = "";

      for (let r = 0; r < tiers; r++) {
        const genNum = pg.genStart + r;
        let cellsHtml = `<th class="gen-col"><span class="vtext">${genNum}世</span></th>`;

        let c = 0;
        while (c < colCount) {
          const gNode = pg.cols[c].path[r];
          if (!gNode) {
            let span = 1;
            while (c + span < colCount && !pg.cols[c + span].path[r]) span++;
            cellsHtml += `<td class="person-cell empty-cell" colspan="${span}"></td>`;
            c += span;
            continue;
          }

          let span = 1;
          while (c + span < colCount && pg.cols[c + span].path[r] && pg.cols[c + span].path[r].id === gNode.id) {
            span++;
          }

          const n = gNode.raw;
          const contRef = (r === tiers - 1) ? pg.cols[c].contRef : null;
          const topFromBadge = (r === 0 && c === 0 && pg.fromPage)
            ? `<span class="p-ref" data-jump="${pg.fromPage}">上承 ${pg.fromPage}面</span>` : "";
          const bottomToBadge = (contRef && contRef.toPage)
            ? `<span class="p-ref" data-jump="${contRef.toPage}">下見 ${contRef.toPage}面</span>` : "";

          const relText = (r === 0 && pg.fromPage) ? "續" : (gNode.relLabel || "");
          const roleClean = n.role ? n.role.replace(/·/g, " ") : "";

          cellsHtml += `
            <td class="person-cell" colspan="${span}">
              <div class="cell-flow">
                <span class="p-tag src-${n.src}">${SRC_SHORT[n.src]}</span>
                <span class="p-name ${n.tier === 1 ? "tier1" : ""}">${n.hanja}</span>
                ${showHangul ? `<span class="p-hangul">${n.hangul}</span>` : ""}
                ${relText ? `<span class="p-meta" style="color:#6b5c42;">[${relText}]</span>` : ""}
                ${showRole && roleClean ? `<span class="p-meta">${roleClean}</span>` : ""}
                ${n.life ? `<span class="p-meta" style="color:#666;">${n.life}</span>` : ""}
                ${topFromBadge}${bottomToBadge}
              </div>
            </td>`;
          c += span;
        }

        if (colCount < maxCols) {
          cellsHtml += `<td class="person-cell empty-cell" colspan="${maxCols - colCount}"></td>`;
        }
        rowsHtml += `<tr>${cellsHtml}</tr>`;
      }

      return `
        <section class="bochop-page ${orient}" id="bochop-p-${pg.pageNo}">
          <div class="bochop-frame">
            <div class="bochop-inner">
              <div class="bochop-header">
                <span class="bh-page">第 ${pg.pageNo} 面 / 全 ${totalPages} 面</span>
                <span class="bh-center">慶州李氏 朝鮮科宦譜 世系圖 — ${pg.title}${pg.isHorizontalCont ? " (續)" : ""}</span>
                <span>${pg.genStart}世 ~ ${pg.genStart + tiers - 1}世</span>
              </div>
              <table class="bochop-table"><tbody>${rowsHtml}</tbody></table>
            </div>
          </div>
        </section>`;
    });

    if (showAppendix) {
      htmlParts.push(...renderAppendixPagesHtml(appendixChunks, pages.length + 1, totalPages, orient, showHangul));
    }

    bochopPagesEl.innerHTML = htmlParts.join("");

    bochopPagesEl.querySelectorAll("[data-jump]").forEach(el => {
      el.addEventListener("click", () => {
        const target = document.getElementById("bochop-p-" + el.getAttribute("data-jump"));
        if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });
  }

  function toggleBochopMode(enable) {
    isBochopMode = enable;
    bochopWrap.classList.toggle("active", enable);
    document.getElementById("canvasWrap").style.display = enable ? "none" : "block";
    inspector.style.display = enable ? "none" : "flex";
    btnModeBochop.textContent = enable ? "그래프 보기" : "전통 족보(인쇄)";
    if (enable) renderBochop();
  }

  // ===== 5. 팬/줌, 검색, 내보내기 이벤트 =====
  const canvasWrap = document.getElementById("canvasWrap");
  let dragging = false, dragStart = { x: 0, y: 0 };

  canvasWrap.addEventListener("mousedown", (e) => {
    if (e.target.closest("button") || e.target.closest(".legend")) return;
    dragging = true;
    dragStart = { x: e.clientX - pan.x, y: e.clientY - pan.y };
  });
  window.addEventListener("mousemove", (e) => {
    if (!dragging) return;
    pan.x = e.clientX - dragStart.x;
    pan.y = e.clientY - dragStart.y;
    updateTransform();
  });
  window.addEventListener("mouseup", () => { dragging = false; });

  canvasWrap.addEventListener("wheel", (e) => {
    e.preventDefault();
    const rect = canvasWrap.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const factor = e.deltaY < 0 ? 1.14 : 0.88;
    const nk = Math.min(2.6, Math.max(0.12, pan.k * factor));
    pan.x = mx - (mx - pan.x) * (nk / pan.k);
    pan.y = my - (my - pan.y) * (nk / pan.k);
    pan.k = nk;
    updateTransform();
  }, { passive: false });

  svg.addEventListener("click", () => {
    selectedId = null;
    highlightSet.clear();
    render();
  });

  document.getElementById("branchSelect").addEventListener("change", (e) => {
    currentBranch = e.target.value;
    if (isBochopMode) { renderBochop(); return; }
    selectedId = null; highlightSet.clear();
    render();
    fitToScreen();
  });
  document.getElementById("sourceSelect").addEventListener("change", (e) => {
    currentSource = e.target.value;
    if (!isBochopMode) render();
  });
  document.getElementById("btnExpandAll").addEventListener("click", () => {
    if (isBochopMode) toggleBochopMode(false);
    allNodes.forEach(n => { if (nodeInBranch(n, currentBranch)) n.collapsed = false; });
    render();
    fitToScreen();
  });
  document.getElementById("btnExpandCore").addEventListener("click", () => {
    if (isBochopMode) toggleBochopMode(false);
    applyCoreCollapse();
    render();
    fitToScreen();
  });
  document.getElementById("btnFit").addEventListener("click", () => {
    if (isBochopMode) toggleBochopMode(false);
    fitToScreen();
  });
  document.getElementById("btnZoomIn").addEventListener("click", () => { pan.k = Math.min(2.6, pan.k * 1.2); updateTransform(); });
  document.getElementById("btnZoomOut").addEventListener("click", () => { pan.k = Math.max(0.12, pan.k * 0.82); updateTransform(); });
  document.getElementById("btnZoomReset").addEventListener("click", () => { pan.k = 1; updateTransform(); });

  document.getElementById("btnToggleInsp").addEventListener("click", () => {
    if (isBochopMode) toggleBochopMode(false);
    inspector.classList.toggle("collapsed");
  });
  document.getElementById("btnCloseInsp").addEventListener("click", () => inspector.classList.add("collapsed"));

  btnModeBochop.addEventListener("click", () => toggleBochopMode(!isBochopMode));
  document.getElementById("btnBackToTree").addEventListener("click", () => toggleBochopMode(false));
  document.getElementById("bochopTiers").addEventListener("change", renderBochop);
  document.getElementById("bochopOrient").addEventListener("change", renderBochop);
  document.getElementById("bochopHangul").addEventListener("change", renderBochop);
  document.getElementById("bochopRole").addEventListener("change", renderBochop);
  document.getElementById("bochopAppendix").addEventListener("change", renderBochop);
  document.getElementById("btnPrintBochop").addEventListener("click", () => window.print());

  const searchInput = document.getElementById("searchInput");
  const searchResults = document.getElementById("searchResults");
  searchInput.addEventListener("input", () => {
    const q = searchInput.value.trim().toLowerCase();
    if (!q) { searchResults.style.display = "none"; return; }
    const matches = allNodes.filter(n =>
      n.hanja.toLowerCase().includes(q) ||
      n.hangul.toLowerCase().includes(q) ||
      n.role.toLowerCase().includes(q) ||
      n.page.toLowerCase().includes(q) ||
      n.note.toLowerCase().includes(q)
    );
    if (!matches.length) {
      searchResults.innerHTML = `<div class="sr-item" style="color:#888">검색 결과 없음</div>`;
    } else {
      searchResults.innerHTML = matches.slice(0, 35).map(m => `
        <div class="sr-item" data-id="${m.id}">
          <div><b>${m.hanja}</b> ${m.hangul} <span class="sr-sub">(${m.role || "-"})</span></div>
          <span class="badge b-${m.src}" style="margin:0">${SRC_LABEL[m.src]}</span>
        </div>
      `).join("") + (matches.length > 35 ? `<div class="sr-item" style="color:#666;justify-content:center;">외 ${matches.length - 35}건 더 있음</div>` : "");
      searchResults.querySelectorAll("[data-id]").forEach(el => {
        el.addEventListener("click", () => {
          focusNodeById(Number(el.getAttribute("data-id")));
          searchResults.style.display = "none";
        });
      });
    }
    searchResults.style.display = "block";
  });
  document.addEventListener("click", (e) => {
    if (!e.target.closest(".search-wrap")) searchResults.style.display = "none";
  });

  document.getElementById("btnExportSvg").addEventListener("click", () => {
    if (isBochopMode) render();
    if (!visibleNodes.length) return;
    const xs = visibleNodes.map(v => v.x);
    const ys = visibleNodes.map(v => v.y);
    const minX = Math.min(...xs) - 50, maxX = Math.max(...xs) + 240;
    const minY = Math.min(...ys) - 40, maxY = Math.max(...ys) + 40;
    const w = Math.ceil(maxX - minX), h = Math.ceil(maxY - minY);

    const cloneViewport = viewport.cloneNode(true);
    cloneViewport.setAttribute("transform", `translate(${-minX},${-minY})`);
    const svgOut = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" style="background:#f6f4ef;font-family:'Malgun Gothic','Noto Sans KR',sans-serif;">${cloneViewport.outerHTML}</svg>`;

    const blob = new Blob([svgOut], { type: "image/svg+xml;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `경주이씨_조선과환보_계보도_${currentBranch}.svg`;
    a.click();
    URL.revokeObjectURL(a.href);
  });

  document.getElementById("btnExportJson").addEventListener("click", () => {
    const payload = {
      meta: loadedMeta || {
        title: "조선과환보 경주이씨 3편 통합 계보 및 미연결 부록 데이터",
        exportedAt: new Date().toISOString()
      },
      nodes: allNodes.map(({ children, collapsed, ...rest }) => ({
        ...rest,
        sourceLabel: SRC_LABEL[rest.src],
        tierLabel: TIER_LABEL[rest.tier]
      })),
      edges: allNodes.filter(n => n.pid > 0).map(n => ({
        source: n.pid, target: n.id, relation: n.rel
      })),
      appendix: appendixList
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "data.json";
    a.click();
    URL.revokeObjectURL(a.href);
  });

  // 실행
  init();
})();