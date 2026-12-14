"use strict";
const $ = id => document.getElementById(id);
const purposes = {agenda: "议程", record: "会后记录", correction: "补充或更正", background: "背景", exemplar: "范文", other: "其他"};
const initial = [];
const supplements = [];
let activeRun;
let responseId;
let versionId;
let polling;

async function api(url, options) {
  const response = await fetch(url, options);
  if (!response.ok) {
    const value = await response.json().catch(() => ({}));
    throw new Error(typeof value.detail === "string" ? value.detail : "请求未能完成，请核对填写内容。");
  }
  return response;
}

function jsonPost(url, value) {
  return api(url, {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(value)});
}

function bind(formId, handler) {
  $(formId).addEventListener("submit", async event => {
    event.preventDefault();
    const submit = event.submitter;
    if (submit?.disabled) return;
    if (submit) submit.disabled = true;
    $("feedback").textContent = "";
    try { await handler(event.currentTarget); }
    catch (error) { $("feedback").textContent = error.message; }
    finally { if (submit) submit.disabled = false; }
  });
}

function uploadForm(form, entries, list) {
  const select = $(form).elements.purpose;
  select.append(...Object.entries(purposes).map(([value, text]) => new Option(text, value)));
  bind(form, async node => {
    const data = new FormData(node);
    const purpose = data.get("purpose");
    data.delete("purpose");
    const file = await (await api("/api/assets", {method: "POST", body: data})).json();
    entries.push({id: file.id, purpose});
    const row = document.createElement("li");
    row.textContent = file.name + (file.parsed ? " · 已读取 " : " · " + file.error + " ");
    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = "移除";
    remove.onclick = async () => {
      try {
        await api("/api/assets/" + file.id, {method: "DELETE"});
        entries.splice(entries.findIndex(entry => entry.id === file.id), 1);
        row.remove();
      } catch (error) { $("feedback").textContent = error.message; }
    };
    row.append(remove);
    $(list).append(row);
    node.elements.file.value = "";
  });
}

async function act(url, details) {
  const encoded = new TextEncoder().encode(url + "\n" + JSON.stringify(details));
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", encoded));
  const identity = "govwriter-pending-" + Array.from(digest, byte => byte.toString(16).padStart(2, "0")).join("");
  const key = sessionStorage.getItem(identity) || crypto.randomUUID();
  sessionStorage.setItem(identity, key);
  const result = await (await jsonPost(url, {...details, request_id: key})).json();
  sessionStorage.removeItem(identity);
  openRun(result.run);
  await refreshList();
}

async function refreshList() {
  const runs = await (await api("/api/runs")).json();
  $("runs").replaceChildren(new Option("选择任务", ""), ...runs.map(r => new Option(r.name, r.id)));
  $("runs").value = activeRun || "";
}

const statusLabels = {
  queued: "已受理，等待处理", retrieval: "正在查找适用材料", prepared: "已完成写前核对",
  selection: "正在生成通讯稿", writer_saved: "已保存完整原稿，正在核对",
  needs_recovery: "本次处理暂时中断，可继续检查原任务", resume: "正在恢复原任务",
  verified_storage: "稿件已保存", clarification: "等待补充", notice: "本次任务已结束",
};

async function refresh() {
  const current = activeRun;
  const info = await (await api("/api/runs/" + current)).json();
  if (activeRun !== current) return;
  $("status").textContent = statusLabels[info.stage] || "正在处理";
  $("controls").hidden = !["queued", "running"].includes(info.status);
  $("retry").hidden = info.stage !== "needs_recovery";
  if (info.response) {
    clearTimeout(polling);
    responseId = info.response.id;
    $("questions").hidden = info.response.kind !== "clarification";
    if (! $("questions").hidden) {
      $("question-list").replaceChildren(...info.response.body.map(question => {
        const item = document.createElement("li");
        item.textContent = question;
        return item;
      }));
    }
    if (info.response.kind === "notice") $("status").textContent = info.response.body;
    if (info.version) {
      const version = await (await api("/api/versions/" + info.version.id)).json();
      if (activeRun !== current) return;
      versionId = version.id;
      $("version").textContent = "v" + version.number;
      $("title").textContent = version.title;
      $("body").replaceChildren(...version.paragraphs.map(text => {
        const paragraph = document.createElement("p");
        paragraph.textContent = text;
        return paragraph;
      }));
      $("word").href = "/api/versions/" + versionId + "/word";
      $("article").hidden = false;
    }
  } else if (info.stage !== "needs_recovery" && !document.hidden) {
    polling = setTimeout(tick, 600);
  }
}

async function tick() {
  try { await refresh(); }
  catch (error) { $("feedback").textContent = error.message; }
}

function openRun(id) {
  if (!id) return;
  const changed = activeRun !== id;
  activeRun = id;
  if (changed) {
    supplements.length = 0;
    $("supplement-attachments").replaceChildren();
    $("supplement").reset();
  }
  history.replaceState(null, "", "/?run=" + encodeURIComponent(id));
  $("runs").value = id;
  clearTimeout(polling);
  $("article").hidden = $("questions").hidden = true;
  tick();
}

async function enter() {
  await refreshList();
  $("login").hidden = true;
  $("workspace").hidden = false;
  openRun(new URLSearchParams(location.search).get("run"));
}

bind("login", async form => {
  const data = new FormData(form);
  await api("/api/sign-in", {method: "POST", body: data});
  form.reset();
  await enter();
});
bind("commission", async form => {
  await act("/api/runs", {...Object.fromEntries(new FormData(form)), attachments: initial});
});
bind("supplement", async form => {
  const value = Object.fromEntries(new FormData(form));
  const {clear_target, target, ...reply} = value;
  await act("/api/supplements", {...reply, target: clear_target ? "" : target.trim() || null,
    response: responseId, attachments: supplements});
});
uploadForm("initial-upload", initial, "attachments");
uploadForm("supplement-upload", supplements, "supplement-attachments");
$("runs").onchange = event => openRun(event.target.value);
for (const action of ["retry", "cancel"]) {
  $(action).onclick = async () => {
    try { await jsonPost("/api/runs/" + activeRun + "/" + action, {}); openRun(activeRun); }
    catch (error) { $("feedback").textContent = error.message; }
  };
}
$("copy").onclick = async () => {
  try {
    const response = await api("/api/versions/" + versionId + "/copy");
    await navigator.clipboard.writeText(await response.text());
    $("feedback").textContent = "已复制当前版本。";
  } catch (error) { $("feedback").textContent = error.message; }
};
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && activeRun) { clearTimeout(polling); tick(); }
});
enter().catch(() => {});
