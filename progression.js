// 2부 명단 재배치 이전의 인식 ID를 새 ID로 변환합니다.
function migrateLegacyCharacterIds(stored) {
    if (!stored || stored.characterIdVersion >= 2) return stored;
    const remap = value => {
        const id = Number(value);
        if (!Number.isFinite(id) || id === 137 || id === 138) return null;
        if (id >= 139 && id <= 168) return id - 2;
        if (id >= 169 && id <= 178) return id - 1;
        return id;
    };
    const result = { ...stored, characterIdVersion: 2 };
    const deferred = { ...(stored.deferredCharacterProgress || {}) };
    const deferredKeys = { 137: 'christina-brecht', 138: 'christina-griffin-rider' };
    for (const field of ['discoveredCharacterIds', 'lastRunCharacterIds']) {
        if (!Array.isArray(stored[field])) continue;
        for (const id of stored[field]) {
            if (deferredKeys[id]) deferred[deferredKeys[id]] = { ...deferred[deferredKeys[id]], discovered: true };
        }
        result[field] = [...new Set(stored[field].map(remap).filter(id => id !== null))];
    }
    if (stored.bondRecords && typeof stored.bondRecords === 'object' && !Array.isArray(stored.bondRecords)) {
        result.bondRecords = {};
        for (const [key, record] of Object.entries(stored.bondRecords)) {
            if (deferredKeys[key]) {
                deferred[deferredKeys[key]] = { ...deferred[deferredKeys[key]], bond: record };
            } else {
                const mapped = /^\d+$/.test(key) ? remap(key) : key;
                if (mapped !== null) result.bondRecords[mapped] = record;
            }
        }
    }
    const pending = [...new Set([
        ...(Array.isArray(stored.pendingHeadhuntIds) ? stored.pendingHeadhuntIds : []),
        ...(stored.pendingPreservedCharacterId ? [stored.pendingPreservedCharacterId] : [])
    ].map(Number))];
    result.headhuntTickets = { ...(stored.headhuntTickets || {}) };
    result.pendingHeadhuntIds = [];
    for (const id of pending) {
        if (deferredKeys[id]) {
            const rarity = id === 137 ? 'SSR' : 'UR';
            result.headhuntTickets[rarity] = (Number(result.headhuntTickets[rarity]) || 0) + 1;
        } else {
            const mapped = remap(id);
            if (mapped !== null) result.pendingHeadhuntIds.push(mapped);
        }
    }
    result.pendingPreservedCharacterId = null;
    result.deferredCharacterProgress = deferred;
    return result;
}

// 캐시가 91번을 사용하면서 심소미의 인식 ID가 179번으로 이동했습니다.
function migrateCashInsertionIds(stored) {
    if (!stored || stored.characterIdVersion >= 3) return stored;
    const legacy = migrateLegacyCharacterIds(stored);
    const remap = value => Number(value) === 91 ? 179 : value;
    const result = { ...legacy, characterIdVersion: 3 };
    for (const field of ['discoveredCharacterIds', 'lastRunCharacterIds', 'pendingHeadhuntIds']) {
        if (Array.isArray(legacy[field])) result[field] = legacy[field].map(remap);
    }
    if (legacy.pendingPreservedCharacterId != null) {
        result.pendingPreservedCharacterId = remap(legacy.pendingPreservedCharacterId);
    }
    if (legacy.bondRecords && typeof legacy.bondRecords === 'object' && !Array.isArray(legacy.bondRecords)) {
        result.bondRecords = Object.fromEntries(Object.entries(legacy.bondRecords)
            .map(([key, record]) => [key === '91' ? '179' : key, record]));
    }
    return result;
}

// 캐시 다음 인물들의 ID를 한 칸씩 이동한 기록을 변환합니다.
function migrateCharacterIds(stored) {
    if (!stored || stored.characterIdVersion >= 4) return stored;
    const previous = migrateCashInsertionIds(stored);
    const remap = value => {
        const id = Number(value);
        return id === 179 ? 92 : id >= 92 && id <= 178 ? id + 1 : value;
    };
    const result = { ...previous, characterIdVersion: 4 };
    for (const field of ['discoveredCharacterIds', 'lastRunCharacterIds', 'pendingHeadhuntIds']) {
        if (Array.isArray(previous[field])) result[field] = previous[field].map(remap);
    }
    if (previous.pendingPreservedCharacterId != null) {
        result.pendingPreservedCharacterId = remap(previous.pendingPreservedCharacterId);
    }
    if (previous.bondRecords && typeof previous.bondRecords === 'object' && !Array.isArray(previous.bondRecords)) {
        result.bondRecords = Object.fromEntries(Object.entries(previous.bondRecords)
            .map(([key, record]) => [/^\d+$/.test(key) ? String(remap(key)) : key, record]));
    }
    return result;
}

// 회차를 넘어 계승되는 유대 및 도감 보상 규칙
const bondRules = {
    gains: { sortieFailure: 5, sortieSuccess: 10, sortieGreatSuccess: 15, storySuccess: 20, traitSuccess: 10 },
    powerPerLevel: { N: 50, R: 45, SR: 40, SSR: 30, UR: 25 },
    designatedCosts: { N: 25, R: 30, SR: 50, SSR: 75, UR: 150 },
    traitLevels: { 1: [1], 2: [1, 3], 3: [1, 3, 5], 4: [1, 3, 4, 5] }
};

const archiveMilestones = [
    { percent: 20, tickets: { SR: 2, SSR: 1 }, description: 'SR 2장 · SSR 1장 · 시작 자금/이터니움 +100' },
    { percent: 40, tickets: { SR: 1, SSR: 2 }, description: 'SR 1장 · SSR 2장 · 매 턴 자금/이터니움 +10' },
    { percent: 60, tickets: { SSR: 3 }, description: 'SSR 3장 · 시작 평판 +150 · 선택 영입 +1명' },
    { percent: 80, tickets: { SSR: 3 }, description: 'SSR 3장 · 유대 획득량 ×1.5 · 선택 영입 +1명' },
    { percent: 100, tickets: { SSR: 5 }, description: 'SSR 5장 · 선택 영입 +3명' }
];

function getBondIdentity(characterOrId) {
    if (typeof characterOrId === 'object' && characterOrId?.generic) {
        return 'generic:' + characterOrId.rarity + ':' + characterOrId.name;
    }
    const id = Number(typeof characterOrId === 'object' ? characterOrId?.id : characterOrId);
    const base = characterCatalog.find(entry => entry.awakeningFormId === id);
    return base ? base.id : id;
}

// 일반형과 각성형은 같은 인물로 취급합니다.
function hasOwnedCharacterIdentity(characterOrId, members = game.characters) {
    const identity = getBondIdentity(characterOrId);
    return members.some(member => getBondIdentity(member) === identity);
}

function getBondRecord(id) {
    return metaProgress.bondRecords[getBondIdentity(id)] || { experience: 0, extended: false, designatedUnlocked: false, maxUnlocked: false };
}

function isAwakeningForm(id) {
    return Boolean(characterCatalog.find(entry => entry.id === Number(id))?.awakeningOnly);
}

function getBondLevel(characterOrId) {
    const experience = getBondRecord(characterOrId).experience;
    const id = typeof characterOrId === 'object' ? characterOrId.id : characterOrId;
    if (isAwakeningForm(id) && experience >= 100) return Math.min(10, 5 + Math.floor((experience - 100) / 20));
    return Math.min(5, 1 + Math.floor(experience / 25));
}

function getBondPowerBonus(character) {
    const definition = characterCatalog.find(entry => entry.id === character.id);
    if ((!definition && !character.generic) || definition?.nonCombat || character.nonCombat) return 0;
    return (getBondLevel(character) - 1) * (bondRules.powerPerLevel[definition?.rarity || character.rarity] || 0);
}

function getTraitUnlockLevel(traits, index) {
    return (bondRules.traitLevels[traits.length] || bondRules.traitLevels[4])[index] || 5;
}

function getActiveCharacterTraits(character) {
    const traits = characterCatalog.find(entry => entry.id === character.id)?.traits || [];
    const level = getBondLevel(character.id);
    return traits.filter((trait, index) => level >= getTraitUnlockLevel(traits, index));
}

function getArchiveTargets() {
    return characterCatalog.filter(entry => !entry.testOnly && !entry.unobtainable);
}

function getArchiveProgress() {
    const targets = getArchiveTargets();
    const discovered = new Set(metaProgress.discoveredCharacterIds);
    const count = targets.filter(entry => discovered.has(entry.id)).length;
    return { count, total: targets.length, percent: targets.length ? count / targets.length * 100 : 0 };
}

function refreshArchiveUnlocks() {
    const { count, total } = getArchiveProgress();
    if (!total) return false;
    let changed = false;
    for (const milestone of archiveMilestones) {
        if (count * 100 >= total * milestone.percent && !metaProgress.archiveUnlocks.includes(milestone.percent)) {
            metaProgress.archiveUnlocks.push(milestone.percent);
            changed = true;
        }
    }
    return changed;
}

function hasArchiveReward(percent) {
    return metaProgress.archiveUnlocks.includes(percent);
}

function addBondExperience(character, action) {
    const amount = bondRules.gains[action];
    if (!character || !amount || (!character.generic && !characterCatalog.some(entry => entry.id === character.id))) return 0;
    const id = getBondIdentity(character);
    const record = { ...getBondRecord(character) };
    const cap = record.extended ? 200 : 100;
    const before = record.experience;
    record.experience = Math.min(cap, before + amount * (hasArchiveReward(80) ? 1.5 : 1));
    if (!character.generic && !isAwakeningForm(character.id) && record.experience >= 100) record.designatedUnlocked = true;
    if (record.extended && record.experience >= 200) record.maxUnlocked = true;
    metaProgress.bondRecords[id] = record;
    saveMetaProgress();
    return record.experience - before;
}

function unlockExtendedBond(baseId) {
    const id = getBondIdentity(baseId);
    const record = { ...getBondRecord(id), extended: true };
    if (record.experience >= 200) record.maxUnlocked = true;
    metaProgress.bondRecords[id] = record;
    saveMetaProgress();
}

function awardTeamBond(teams, action) {
    const teamIds = new Set(teams.map(team => team.id));
    return game.characters.filter(character => teamIds.has(character.teamId))
        .map(character => ({ character, amount: addBondExperience(character, action) }))
        .filter(entry => entry.amount > 0)
        .map(entry => ({ label: entry.character.name + ' 유대감', amount: entry.amount, section: '유대 성과' }));
}

function renderBondDetails(character) {
    const record = getBondRecord(character);
    const level = getBondLevel(character);
    const cap = isAwakeningForm(character.id) ? 200 : 100;
    const traits = characterCatalog.find(entry => entry.id === character.id)?.traits || [];
    const active = getActiveCharacterTraits(character);
    return '<section class="bond-panel"><span class="team-label">BOND RECORD</span><h3>유대 Lv.' + level + '</h3>' +
        '<p>유대감 ' + record.experience + '/' + cap + ' · 추가 전투력 +' + getBondPowerBonus(character) + '</p>' +
        '<div class="bond-track"><span style="width:' + Math.min(100, record.experience / cap * 100) + '%"></span></div>' +
        '<p>특성 ' + (traits.map((trait, index) => active.includes(trait)
            ? escapeHTML(characterTraitLabels[trait] || trait)
            : escapeHTML(characterTraitLabels[trait] || trait) + ' · Lv.' + getTraitUnlockLevel(traits, index) + ' 잠김').join(' / ') || '없음') + '</p>' +
        '<p>지정 영입 ' + (record.designatedUnlocked && !isAwakeningForm(character.id) ? '해금' : 'Lv.5 해금') +
        (isAwakeningForm(character.id) ? ' · 각성 Lv.5 자금/이터니움 +5, Lv.10 각성 비용/대기 완화' : '') + '</p></section>';
}

function renderArchiveProgress() {
    const { count, total, percent } = getArchiveProgress();
    return '<section class="bond-panel"><h3>인물도감 달성률 ' + percent.toFixed(1) + '%</h3>' +
        '<p>' + count + ' / ' + total + '명</p><div class="bond-track"><span style="width:' + Math.min(100, percent) + '%"></span></div>' +
        '<div class="bond-milestones">' + archiveMilestones.map(milestone =>
            '<div><strong>' + milestone.percent + '% · ' + (hasArchiveReward(milestone.percent) ? '달성' : '잠김') +
            '</strong><p>' + milestone.description + '</p></div>').join('') + '</div></section>';
}

function applyArchiveStartRewards() {
    if (hasArchiveReward(20)) {
        game.resources.funds = Math.min(game.maxResources.funds, game.resources.funds + 100);
        game.resources.eternium = Math.min(game.maxResources.eternium, game.resources.eternium + 100);
    }
    if (hasArchiveReward(60)) game.resources.reputation = Math.min(game.maxResources.reputation, game.resources.reputation + 150);
    if (!metaProgress.archiveTicketsClaimedForRun) {
        for (const milestone of archiveMilestones.filter(item => hasArchiveReward(item.percent))) {
            for (const [rarity, count] of Object.entries(milestone.tickets)) metaProgress.headhuntTickets[rarity] += count;
        }
        metaProgress.archiveTicketsClaimedForRun = true;
    }
    saveMetaProgress();
}

function getStartRecruitLimit() {
    return hasArchiveReward(100) ? 5 : hasArchiveReward(80) ? 2 : hasArchiveReward(60) ? 1 : 0;
}

function renderDesignatedRecruitment() {
    const candidates = characterCatalog.filter(entry => !entry.awakeningOnly && !entry.testOnly && !entry.unobtainable
        && (getBondRecord(entry.id).designatedUnlocked || getSidequestDesignatedCost(entry.id)) && isCharacterEpisodeUnlocked(entry)
        && !game.characters.some(person => getBondIdentity(person) === getBondIdentity(entry.id)));
    return '<section class="bond-panel"><h3>지정 영입</h3><p>유대 또는 서브 퀘스트로 해금한 인물을 정보로 영입합니다. 턴은 소모하지 않습니다.</p>' +
        (candidates.length ? candidates.map(entry => '<button type="button" class="secondary-button" data-designated-recruit="' + entry.id +
            '" ' + (game.resources.information < (getSidequestDesignatedCost(entry.id) || bondRules.designatedCosts[entry.rarity]) ? 'disabled' : '') + '>' +
            escapeHTML(entry.name) + ' · 정보 ' + (getSidequestDesignatedCost(entry.id) || bondRules.designatedCosts[entry.rarity]) + '</button>').join('') : '<p>현재 지정 영입 가능한 인물이 없습니다.</p>') + '</section>';
}

function designatedRecruit(id) {
    const entry = characterCatalog.find(person => person.id === id);
    if (!runActive || !entry || entry.awakeningOnly || entry.testOnly || entry.unobtainable ||
        !(getBondRecord(id).designatedUnlocked || getSidequestDesignatedCost(id)) || !isCharacterEpisodeUnlocked(entry) ||
        game.characters.some(person => getBondIdentity(person) === getBondIdentity(id))) return;
    const cost = getSidequestDesignatedCost(id) || bondRules.designatedCosts[entry.rarity];
    if (!cost || game.resources.information < cost) return;
    changeResource('information', -cost);
    const recruited = createCharacterInstance(id, game.turn);
    game.characters.push(recruited);
    recordCharacterDiscovery(recruited);
    const changes = applyCharacterAcquisitionEffects(recruited);
    renderCharacters();
    updateUI();
    showActionToast(entry.name + ' 지정 영입', [{ label: '정보', amount: -cost }, ...changes]);
}

function chooseStartRecruits(onComplete) {
    const limit = getStartRecruitLimit();
    if (!limit) { onComplete(); return; }
    const candidates = characterCatalog.filter(entry => !entry.awakeningOnly && !entry.testOnly && !entry.unobtainable
        && metaProgress.discoveredCharacterIds.includes(entry.id) && isCharacterEpisodeUnlocked(entry)
        && entry.id !== managementStartCharacterId && !hasOwnedCharacterIdentity(entry.id));
    if (!candidates.length) { onComplete(); return; }
    const dialog = document.createElement('dialog');
    dialog.className = 'bond-recruit-dialog';
    dialog.innerHTML = '<h2>시작 인재 선택</h2><p>최대 ' + limit + '명까지 무료로 합류시킬 수 있습니다.</p>' +
        '<div class="bond-recruit-list">' + candidates.map(entry => '<label><input type="checkbox" value="' + entry.id +
            '"> ' + escapeHTML(entry.name) + ' · ' + entry.rarity + '</label>').join('') +
        '</div><button type="button" class="primary-button" data-start-recruits>선택 완료</button>';
    document.body.append(dialog);
    dialog.addEventListener('cancel', event => event.preventDefault());
    dialog.addEventListener('change', event => {
        if (dialog.querySelectorAll('input:checked').length > limit) event.target.checked = false;
    });
    dialog.querySelector('[data-start-recruits]').addEventListener('click', () => {
        for (const input of dialog.querySelectorAll('input:checked')) {
            const recruited = createCharacterInstance(Number(input.value));
            if (recruited && !hasOwnedCharacterIdentity(recruited.id)) {
                game.characters.push(recruited);
                applyCharacterAcquisitionEffects(recruited);
            }
        }
        dialog.close();
        dialog.remove();
        onComplete();
    }, { once: true });
    dialog.showModal();
}
