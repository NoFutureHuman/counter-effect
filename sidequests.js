// 각 단계는 한 턴에 진행합니다. 전투 단계의 권장 전투력은 단계별로 증가합니다.
const sidequestDefinitions = [
    { id: 'alice-emergency', name: '앨리스 이머전시', allies: [95], powers: [500,1000,1500,2000,2500], shortPowers: [500,1000,1500], cost: { funds: 30 }, reward: { reputation: 20 }, finish: { reputation: 50 }, recruitChance: 0.05 },
    { id: 'management-failure', name: '관리 실패', allies: [1,19,4], powers: [400,800,1200], checkReduction: 100, cost: { funds: 30 }, reward: { reputation: 20 }, finish: { reputation: 30 }, boostTargets: [19], recruitChance: 0.05 },
    { id: 'last-cherry', name: '마지막 벚꽃이 피는 교정', allies: [90,91,32], turns: 3, cost: { funds: 20 }, alliedCost: { funds: 10 }, finish: { reputation: 15 }, recruitAll: true },
    { id: 'yasha', name: '야차의 법도', allies: [53,57], powers: [700,1400,2100], checkReduction: 150, cost: { eternium: 30 }, reward: { funds: 10, reputation: 10 }, finish: { reputation: 30 }, recruitChance: 0.05 },
    { id: 'bullets-thorns', name: '총탄과 가시', allies: [30,56], turns: 3, cost: { information: 20 }, alliedCost: { information: 10 }, designated: true },
    { id: 'girl-mercenaries', name: '어떤 소녀와 용병의 이야기', allies: [25,29,50,86], turns: 2, cost: { eternium: 20 }, reward: { reputation: 20 }, shortcutCount: 2, recruitAll: true },
    { id: 'unofficial-investigation', name: '비공식 수사', allies: [5,58], turns: 3, cost: { funds: 20 }, reward: { reputation: 20 }, alliedReward: { reputation: 20 }, designated: true },
    { id: 'operation-pathfinder', name: '오퍼레이션:패스파인더', allies: [15,14], powers: [500,1000,1500,2000,2500], shortPowers: [500,1000,1500], cost: { funds: 15, eternium: 15 }, reward: { information: 20, reputation: 15 }, finish: { reputation: 50 }, unlock: 'dead-end-road' }
];

function sidequestTeamMembers(name) {
    return [...(teamupDefinitions.find(team => team.name === name)?.members || [])];
}

function sidequestPowerRange(start, end, count = 3) {
    return Array.from({ length: count }, (_, index) =>
        Math.floor(start + (end - start) * index / Math.max(1, count - 1)));
}

// 2부 퀘스트는 선행 퀘스트와 에피소드 조건을 충족한 뒤 목록에 표시합니다.
sidequestDefinitions.push(
    { id: 'dead-end-road', name: '데드 엔드 로드', prerequisite: ['operation-pathfinder'], allies: [15, 14], powers: sidequestPowerRange(2500, 3500), cost: { eternium: 25 }, reward: { information: 50 }, alliedReward: { information: 75 }, replaceReward: true, designated: true, halfAwaken: [15], turnRewards: { eternium: 10 } },
    { id: 'heir', name: '이어받는 자', allies: sidequestTeamMembers('델타 세븐'), supportCount: 2, powers: sidequestPowerRange(1500, 2500), cost: { eternium: 20 }, reward: { funds: 30 }, alliedReward: { funds: 45 }, replaceReward: true, halfAwaken: [20], turnRewards: { information: 15 } },
    { id: 'bottom-of-shadow', name: '그늘의 밑바닥', allies: [61, 74], turns: 3, cost: { eternium: 30 }, reward: { information: 45 }, alliedReward: { information: 60 }, replaceReward: true, boostTargets: [125], recruitChance: 0.05, finish: { eternium: 50 }, unlock: 'for-you-who-did-not-cry' },
    { id: 'counter-saga', name: '카운터즈 사가', allies: [88, 54, 60], turns: 3, cost: { information: 10 }, alliedReward: { funds: 10, eternium: 10 }, replaceReward: true, recruitAll: true, allOwnedFallback: { funds: 50 } },
    { id: 'old-fear', name: '오래된 공포', allies: [132], powers: sidequestPowerRange(2500, 3500), cost: { eternium: 25 }, reward: { information: 40 }, checkReduction: 1000, designated: true, turnRewards: { reputation: 10 }, unlock: 'ice-corridor' },
    { id: 'find-fluff', name: '털뭉치를 찾아라!', allies: sidequestTeamMembers('화이트 래빗'), turns: 1, cost: { information: 10 }, reward: { reputation: 15 }, alliedReward: { reputation: 30 }, replaceReward: true, unlock: 'unknown-wish' },
    { id: 'maze-end', name: '미로의 끝', allies: [21, 28, 4], supportCount: 2, powers: sidequestPowerRange(1500, 3500, 5), shortPowers: sidequestPowerRange(1500, 2500), cost: { eternium: 30 }, reward: { funds: 40, reputation: 20 }, recruitIds: [28, 21], finish: { funds: 100, eternium: 50 } },
    { id: 'left-alone', name: '홀로 남겨진 것', allies: [65], turns: 3, cost: { eternium: 20 }, reward: { information: 30 }, sigmaSolo: true, sigmaInstant: true, finish: { funds: 50, eternium: 50 }, unlock: 'neverland-more' },
    { id: 'unbroken-flower', name: '부서지지 않는 꽃', allies: [141, 142, 178, 35], supportCount: 2, powers: [0, 2000, 3000], cost: { information: 20 }, reward: { eternium: 30 }, instantSupport: true, designated: true, finish: { reputation: 50 } },
    { id: 'unknown-wish', name: '당신이 모르는 소원', prerequisite: ['find-fluff'], allies: [21, 147, 148, 176], turns: 3, cost: { funds: 20 }, reward: { information: 30 }, instantIds: [21], shortTurns: 2, finish: { reputation: 150 } },
    { id: 'witch-legacy', name: '대마녀의 유산', allies: sidequestTeamMembers('스트레가'), supportCount: 2, powers: sidequestPowerRange(2000, 3000), cost: { funds: 25 }, reward: { eternium: 40 }, alliedReward: { eternium: 60 }, replaceReward: true, halfAwaken: [122], turnRewards: { funds: 20 } },
    { id: 'sun-trail', name: '해를 부르는 궤적', allies: sidequestTeamMembers('나나하라 가문연합'), powers: sidequestPowerRange(2000, 3000), cost: { eternium: 15 }, reward: { funds: 30 }, alliedReward: { funds: 45 }, replaceReward: true, recruitChance: 0.05, finish: { reputation: 50 }, unlock: 'moon-formless' },
    { id: 'weak-and-strong', name: '약한 자와 강한자', allies: [143, 144, 174], powers: sidequestPowerRange(1000, 2000), cost: { eternium: 10 }, reward: { funds: 20 }, alliedReward: { funds: 35 }, replaceReward: true, designated: true, finish: { funds: 50 } },
    { id: 'moon-formless', name: '달을 가르는 무형', prerequisite: ['sun-trail'], allies: [138, 139], powers: sidequestPowerRange(3500, 4500), cost: { eternium: 20 }, reward: { funds: 45 }, alliedReward: { funds: 60 }, replaceReward: true, designatedIds: sidequestTeamMembers('나나하라 가문연합'), halfAwaken: [138], powerBoostTeam: '나나하라 가문연합', finish: { reputation: 50 } },
    { id: 'proof-of-heart', name: '마음의 증명', allies: sidequestTeamMembers('알파트릭스 이노베이션'), supportCount: 2, turns: 3, cost: { information: 20 }, reward: { funds: 35 }, instantSupport: true, halfAwaken: [6], turnRewards: { funds: 20 } },
    { id: 'for-you-who-did-not-cry', name: '울지 않은 너를 위해', prerequisite: ['bottom-of-shadow'], allies: [125], turns: 5, shortTurns: 3, cost: { information: 20 }, reward: { funds: 30 }, halfAwaken: [125], designatedIds: [61, 74], turnRewards: { eternium: 25 } },
    { id: 'demon-bartender', name: '악마, 그리고 바텐더', allies: [153, 154], turns: 3, cost: { information: 15 }, alliedCost: { information: 10 }, designated: true, turnRewards: { funds: 10 } },
    { id: 'carnival', name: '사육제', prerequisite: ['maze-end', 'for-you-who-did-not-cry'], allies: [166, 159], turns: 3, cost: { funds: 40, eternium: 40 }, randomRecruitRegion: 'charade', supportedRecruitCount: 2, randomRecruitPerTurn: true, boostTargets: [166, 159], recruitChance: 0.05 },
    { id: 'iron-riders', name: '철의 기수', allies: [130, 162, 163], powers: [0, 0, 2000, 2500, 3000], shortPowers: [0, 3000], cost: { eternium: 40 }, randomRecruitRegion: 'random', boostTargets: [130], recruitChance: 0.05, designatedIds: [162, 163], turnRewards: { reputation: 10 } },
    { id: 'moonless-night', name: '달이 뜨지 않는 밤', allies: [160, 165, 156, 157], turns: 3, cost: { funds: 20 }, reward: { information: 30 }, instantSupport: true, designated: true, finish: { information: 50 } },
    { id: 'neverland-more', name: '네버랜드 모어', prerequisite: ['left-alone'], allies: [65], turns: 3, stageTraits: ['insight', 'negotiation', 'management'], stageCosts: [{ information: 10 }, { funds: 10 }, { eternium: 20 }], sigmaSolo: true, halfAwaken: [65], turnRewards: { funds: 15, eternium: 10, information: 20 } },
    { id: 'ice-corridor', name: '빙류회랑', prerequisite: ['old-fear'], allies: [132], powers: sidequestPowerRange(4000, 5000), cost: { funds: 20, eternium: 20 }, alliedCost: { funds: 20 }, reward: { reputation: 15, information: 20 }, halfAwaken: [132], turnRewards: { eternium: 20 } }
);
sidequestDefinitions.forEach(definition => { definition.episodeRequired ||= 2; });
// 기존 1부 퀘스트는 1부에서만 진행합니다.
sidequestDefinitions.slice(0, 8).forEach(definition => { definition.episodeRequired = 1; });
// 자료에 턴 경과 후 자동 완료가 명시된 퀘스트만 자동 진행합니다.
const automaticSidequestIds = new Set(['last-cherry', 'bullets-thorns', 'demon-bartender']);
sidequestDefinitions.forEach(definition => {
    definition.autoProgress = automaticSidequestIds.has(definition.id);
});

function isSidequestAvailableInEpisode(definition) {
    return game.episode === definition.episodeRequired && (definition.prerequisite || [])
        .every(id => game.sidequests?.[id]?.status === 'complete');
}

function getSidequestSigma() {
    return game.characters.find(member => getBondIdentity(member) === 65);
}

function getSidequestState(id) {
    game.sidequests ||= {};
    return game.sidequests[id] ||= { status: 'available', stage: 0, teamId: null, designatedIds: [] };
}

function getSidequestAllies(definition, team) {
    if (!team) return [];
    const members = game.characters.filter(member => member.teamId === team.id);
    return definition.allies.filter(id => typeof id === 'number' && members.some(member =>
        member.id === id || characterCatalog.find(entry => entry.id === id)?.awakeningFormId === member.id));
}

function getSidequestPlan(definition, state, team) {
    const allies = getSidequestAllies(definition, team);
    const sigmaSolo = Boolean(definition.sigmaSolo && state.solo && getSidequestSigma());
    const supported = sigmaSolo || allies.length >= (definition.supportCount || definition.shortcutCount || 1);
    const short = Boolean(state.short || supported && (
        definition.shortPowers && state.stage < definition.shortPowers.length
        || definition.shortTurns && state.stage < definition.shortTurns
    ));
    const powers = short && definition.shortPowers ? definition.shortPowers : definition.powers;
    const turns = powers?.length || (short && definition.shortTurns ? definition.shortTurns : definition.turns);
    const index = Math.min(state.stage, turns - 1);
    const instant = Boolean(state.stage === 0 && (sigmaSolo && definition.sigmaInstant
        || supported && (definition.instantSupport || definition.shortcutCount)
        || team && getSidequestAllies(definition, team).some(id => definition.instantIds?.includes(id))));
    const requiresTeam = Boolean(definition.stageTraits || powers?.[index]);
    return {
        supported, short, turns, powers, sigmaSolo, instant,
        requiresTeam,
        manual: requiresTeam || !definition.autoProgress,
        trait: definition.stageTraits?.[index],
        cost: definition.stageCosts?.[index] || (supported && definition.alliedCost ? definition.alliedCost : definition.cost),
        required: powers?.[index] ? Math.max(1, powers[index] - (supported ? definition.checkReduction || 0 : 0)) : 0
    };
}

function getSidequestStageSchedule(definition, state, team) {
    const plan = getSidequestPlan(definition, state, team);
    if (plan.instant || state.instantCompleted) return [{
        mode: 'instant', label: definition.autoProgress ? '자동 조사 후 즉시 완료' : '직접 조사 후 즉시 완료'
    }];
    return Array.from({ length: plan.turns }, (_, index) => {
        const trait = definition.stageTraits?.[index];
        const power = plan.powers?.[index] || 0;
        if (trait) return { mode: 'trait', label: characterTraitLabels[trait] + ' 판정' };
        if (power) return { mode: 'combat', label: '전투 판정', power };
        return definition.autoProgress
            ? { mode: 'auto', label: '자동 조사' }
            : { mode: 'investigation', label: '직접 조사' };
    });
}

function renderSidequestScheduleSummary(definition, state, team) {
    const stages = getSidequestStageSchedule(definition, state, team);
    const counts = stages.reduce((result, stage) => {
        result[stage.mode] = (result[stage.mode] || 0) + 1;
        return result;
    }, {});
    const modes = [
        counts.auto && '자동 조사 ' + counts.auto + '턴',
        counts.investigation && '직접 조사 ' + counts.investigation + '턴',
        counts.combat && '직접 전투 판정 ' + counts.combat + '턴',
        counts.trait && '직접 특성 판정 ' + counts.trait + '턴',
        counts.instant && (definition.autoProgress ? '자동 조사 후 즉시 완료' : '직접 조사 후 즉시 완료')
    ].filter(Boolean);
    return `<span class="sidequest-schedule-summary">요구 ${stages.length}턴 · ${modes.join(' / ')}</span>`;
}

function getSidequestNextActionText(definition, state, team) {
    if (state.status !== 'active') return '';
    const plan = getSidequestPlan(definition, state, team);
    const missing = Object.entries(plan.cost || {}).some(([resource, amount]) => game.resources[resource] < amount);
    const action = plan.trait ? '직접 특성 판정' : plan.requiresTeam ? '직접 전투 판정'
        : plan.manual ? '직접 조사' : '자동 조사';
    return `다음 · ${action}${missing ? ' · 자원 부족으로 보류' : ''}`;
}

function renderSidequestStageTimeline(definition, state, team) {
    const stages = getSidequestStageSchedule(definition, state, team);
    return `<div class="sidequest-timeline">${stages.map((stage, index) => {
        const complete = state.status === 'complete' || index < state.stage;
        const current = !complete && index === state.stage;
        return `<div class="sidequest-stage ${complete ? 'is-complete' : current ? 'is-current' : ''}">
            <strong>${index + 1}턴 · ${escapeHTML(stage.label)}</strong>
            <small>${complete ? '완료' : current ? '현재 단계' : '대기'}${stage.power ? ' · 기본 권장 전투력 ' + stage.power : ''}</small>
        </div>`;
    }).join('')}</div>`;
}

function applySidequestResources(resources, changes, section) {
    Object.entries(resources || {}).forEach(([resource, amount]) => {
        const before = game.resources[resource];
        changeResource(resource, amount);
        if (game.resources[resource] !== before) changes.push({
            label: labelsForSortieResource(resource), amount: game.resources[resource] - before, section
        });
    });
}

function recruitSidequestCharacter(id, changes) {
    if (typeof id !== 'number' || game.characters.some(member => getBondIdentity(member) === getBondIdentity(id))) return;
    const definition = characterCatalog.find(entry => entry.id === id);
    if (!definition || definition.awakeningOnly || !isCharacterEpisodeUnlocked(definition)) return;
    const member = createCharacterInstance(id, game.turn);
    game.characters.push(member);
    recordCharacterDiscovery(member);
    changes.push({ label: member.name + ' 영입', amount: 1, unit: '명', section: '서브 퀘스트' });
    changes.push(...applyCharacterAcquisitionEffects(member));
}

function completeSidequest(definition, state, changes) {
    if (state.status === 'complete') return;
    state.status = 'complete';
    applySidequestResources(definition.finish, changes, '서브 퀘스트 완료');
    if (definition.recruitAll && definition.allOwnedFallback && definition.allies.every(id => game.characters.some(member => member.id === id))) {
        applySidequestResources(definition.allOwnedFallback, changes, '서브 퀘스트 완료');
    } else if (definition.recruitAll || definition.recruitIds) {
        (definition.recruitIds || definition.allies).forEach(id => recruitSidequestCharacter(id, changes));
    }
    if (definition.designated || definition.designatedIds) {
        game.sidequestDesignatedIds ||= [];
        for (const id of definition.designatedIds || definition.allies) {
            if (!game.sidequestDesignatedIds.includes(id)) game.sidequestDesignatedIds.push(id);
        }
    }
    if (definition.halfAwaken) {
        game.sidequestHalfAwakenIds ||= [];
        game.sidequestHalfAwakenIds = [...new Set([...game.sidequestHalfAwakenIds, ...definition.halfAwaken])];
    }
    if (definition.turnRewards || definition.randomRecruitPerTurn || definition.powerBoostTeam) {
        game.sidequestEffects ||= {};
        game.sidequestEffects[definition.id] = true;
    }
    if (definition.recruitBoost) {
        game.sidequestRecruitBoosts ||= {};
        for (const id of definition.boostTargets || definition.allies) {
            game.sidequestRecruitBoosts[id] = (game.sidequestRecruitBoosts[id] || 0) + definition.recruitBoost;
        }
    }
    if (definition.recruitChance) {
        game.sidequestRecruitChances ||= {};
        for (const id of definition.boostTargets || definition.allies) {
            if (!game.characters.some(member => getBondIdentity(member) === getBondIdentity(id))) {
                game.sidequestRecruitChances[id] = definition.recruitChance;
            }
        }
    }
    if (definition.unlock) {
        game.eventFlags ||= {};
        game.eventFlags[definition.unlock] = true;
    }
    changes.push({ label: definition.name + ' 완료', amount: 0, unit: '', section: '서브 퀘스트' });
}

function progressSidequest(definition, state, team, changes) {
    const plan = getSidequestPlan(definition, state, team);
    if (Object.entries(plan.cost || {}).some(([resource, amount]) => game.resources[resource] < amount)) return false;
    if (plan.requiresTeam && !team && !plan.sigmaSolo) return false;
    applySidequestResources(Object.fromEntries(Object.entries(plan.cost || {}).map(([key, value]) => [key, -value])), changes, '서브 퀘스트 비용');
    if (plan.trait) {
        const traits = plan.sigmaSolo ? (getCharacterCatalogEntry(getSidequestSigma())?.traits || []) : getTeamLeadershipTraits(team).traitCounts;
        const hasTrait = plan.sigmaSolo ? traits.includes(plan.trait) : traits.has(plan.trait);
        if (!hasTrait) {
            changes.push({ label: definition.name + ' 특성 판정 실패 · 다음 턴 재시도', amount: 0, unit: '', section: '서브 퀘스트' });
            return true;
        }
    }
    if (plan.required && !plan.instant) {
        const power = getOperationalTeamPower(team).total;
        const required = getTeamupRequiredPower(plan.required, [team]);
        const failure = Math.max(0, Math.ceil((required - power) / required * 100));
        const outcome = resolveCharacterBattleOutcome([team], () => Math.random() * 100 < failure ? '실패' : '성공');
        if (outcome === '실패') {
            changes.push({ label: definition.name + ' 전투 판정 실패 · 진행 보류', amount: 0, unit: '', section: '서브 퀘스트' });
            return true;
        }
    }
    state.short = plan.short;
    if (plan.instant) state.instantCompleted = true;
    const stages = plan.instant ? plan.turns - state.stage : 1;
    const reward = plan.supported && definition.replaceReward ? definition.alliedReward : definition.reward;
    const rewardStages = plan.instant && definition.shortTurns ? definition.turns : stages;
    for (let i = 0; i < rewardStages; i++) {
        applySidequestResources(reward, changes, '서브 퀘스트 보상');
        if (plan.supported && !definition.replaceReward) applySidequestResources(definition.alliedReward, changes, '유리 인원 보상');
        if (definition.randomRecruitRegion) {
            const count = plan.supported ? definition.supportedRecruitCount || 1 : 1;
            for (let n = 0; n < count; n++) recruitRandomSidequestCharacter(definition.randomRecruitRegion, changes);
        }
    }
    if (!plan.instant && plan.short && definition.shortTurns && state.stage + stages === plan.turns) {
        for (let i = plan.turns; i < definition.turns; i++) applySidequestResources(reward, changes, '서브 퀘스트 보상');
    }
    const allyIds = plan.sigmaSolo ? [65] : getSidequestAllies(definition, team);
    allyIds.forEach(id => {
        const member = game.characters.find(character => getBondIdentity(character) === getBondIdentity(id));
        if (!member) return;
        const amount = addBondExperience(member, 'traitSuccess');
        if (amount) changes.push({ label: member.name + ' 유대감', amount, section: '서브 퀘스트 유대' });
    });
    state.stage += stages;
    if (state.stage >= plan.turns) completeSidequest(definition, state, changes);
    return true;
}

function recruitRandomSidequestCharacter(region, changes) {
    let candidates = characterCatalog.filter(entry => !entry.awakeningOnly && !entry.testOnly && !entry.unobtainable
        && !entry.specialAcquisitionOnly && isCharacterEpisodeUnlocked(entry)
        && !game.characters.some(member => member.id === entry.id));
    const regional = candidates.filter(entry => entry.region === region);
    if (region !== 'random' && regional.length) candidates = regional;
    const recruited = chooseRecruitmentCharacter(candidates, getRecruitmentRates(game.resources.reputation), region, []);
    if (!recruited) return;
    if (!recruited.generic) { recruitSidequestCharacter(recruited.id, changes); return; }
    const id = Math.max(...game.characters.map(member => Number(member.id) || 0), ...characterCatalog.map(entry => entry.id)) + 1;
    const member = { ...recruited, id, teamId: null, acquiredTurn: game.turn };
    game.characters.push(member);
    changes.push({ label: member.name + ' 영입', amount: 1, unit: '명', section: '서브 퀘스트' });
}

function applySidequestTurnEffects() {
    const changes = [];
    for (const definition of sidequestDefinitions) {
        if (!game.sidequestEffects?.[definition.id]) continue;
        Object.entries(definition.turnRewards || {}).forEach(([resource, amount]) => changeResource(resource, amount));
        if (definition.randomRecruitPerTurn) recruitRandomSidequestCharacter('random', changes);
    }
    return changes;
}

function getSidequestDesignatedCost(id) {
    return (game.sidequestDesignatedIds || []).includes(Number(id)) ? 200 : null;
}

function getSidequestPowerMultiplier(character) {
    return 1 + sidequestDefinitions.reduce((bonus, definition) => {
        if (!game.sidequestEffects?.[definition.id] || !definition.powerBoostTeam) return bonus;
        const team = teamupDefinitions.find(entry => entry.name === definition.powerBoostTeam);
        return bonus + (team && getTeamupMemberId(character.id, team) !== null ? 0.1 : 0);
    }, 0);
}

// 일반 행동으로 턴이 넘어갈 때 조사형 퀘스트도 진행합니다. 자원이 부족하면 일시 정지합니다.
function advanceAutomaticSidequests() {
    const changes = [];
    sidequestDefinitions.forEach(definition => {
        const state = game.sidequests?.[definition.id];
        if (!definition.autoProgress || !state || state.status !== 'active'
            || state.lastTurn === game.turn || !isSidequestAvailableInEpisode(definition)) return;
        const team = game.teams.find(entry => entry.id === state.teamId);
        if (getSidequestPlan(definition, state, team).manual) return;
        if (progressSidequest(definition, state, team, changes)) state.lastTurn = game.turn;
    });
    return changes;
}

function getSidequestFixedRecruitCandidates(region) {
    return Object.entries(game.sidequestRecruitChances || {}).flatMap(([key, chance]) => {
        const character = characterCatalog.find(entry => entry.id === Number(key));
        if (!character || !isCharacterEpisodeUnlocked(character)
            || game.characters.some(member => getBondIdentity(member) === getBondIdentity(character.id))) return [];
        return [{ character, chance }];
    });
}

function getSidequestAdjustedRecruitmentRates(rates, region) {
    const adjusted = { ...rates };
    let reserve = getSidequestFixedRecruitCandidates(region).reduce((sum, entry) => sum + entry.chance * 100, 0);
    const lowTotal = adjusted.N + adjusted.R;
    const fromLow = Math.min(reserve, lowTotal);
    if (lowTotal) {
        adjusted.N -= fromLow * adjusted.N / lowTotal;
        adjusted.R -= fromLow * adjusted.R / lowTotal;
    }
    reserve -= fromLow;
    for (const rarity of ['SR', 'SSR', 'UR']) {
        const amount = Math.min(reserve, adjusted[rarity]);
        adjusted[rarity] -= amount;
        reserve -= amount;
    }
    return adjusted;
}

function rollSidequestRecruitment(region) {
    let roll = Math.random();
    for (const { character, chance } of getSidequestFixedRecruitCandidates(region)) {
        if (roll < chance) return character;
        roll -= chance;
    }
    roll = Math.random();
    for (const [key, chance] of Object.entries(game.sidequestRecruitBoosts || {})) {
        const entry = characterCatalog.find(character => character.id === Number(key));
        if (!entry || entry.awakeningOnly || !isCharacterEpisodeUnlocked(entry)
            || game.characters.some(member => member.id === entry.id)
            || region !== 'random' && entry.region !== region) continue;
        if (roll < chance) return entry;
        roll -= chance;
    }
    return null;
}

function renderSidequestChanges(resources, direction = 1) {
    return Object.entries(resources || {}).map(([resource, amount]) => {
        const change = amount * direction;
        if (!change) return '';
        return `<span class="sidequest-change ${change < 0 ? 'negative' : 'positive'}">${escapeHTML(labelsForSortieResource(resource))} <strong>${change > 0 ? '+' : ''}${change}</strong></span>`;
    }).join('');
}

function getSidequestCharacterNames(ids) {
    return ids.map(id => characterCatalog.find(character => character.id === id)?.name || String(id)).join(', ');
}

function renderSidequestCompletion(definition) {
    const details = [];
    if (definition.designated || definition.designatedIds) {
        details.push(`${escapeHTML(getSidequestCharacterNames(definition.designatedIds || definition.allies))} 지정 영입 해금.`);
    }
    if (definition.recruitAll || definition.recruitIds) {
        details.push(`${escapeHTML(getSidequestCharacterNames(definition.recruitIds || definition.allies))} 영입 (이미 보유한 인물 제외)`);
    }
    if (definition.halfAwaken) details.push(`${escapeHTML(getSidequestCharacterNames(definition.halfAwaken))} 각성 비용 반값.`);
    if (definition.turnRewards) details.push(`매 턴 ${renderSidequestChanges(definition.turnRewards)}`);
    if (definition.randomRecruitPerTurn) details.push('매 턴 무작위 인물 1명 영입.');
    if (definition.powerBoostTeam) details.push(`${escapeHTML(definition.powerBoostTeam)} 전투력 +10%.`);
    if (definition.recruitBoost) {
        details.push(`${escapeHTML(getSidequestCharacterNames(definition.boostTargets || definition.allies))} 영입 확률 <span class="sidequest-change positive">+${Math.round(definition.recruitBoost * 100)}%</span>`);
    }
    if (definition.recruitChance) {
        details.push(`${escapeHTML(getSidequestCharacterNames(definition.boostTargets || definition.allies))} 영입 확률 <span class="sidequest-change positive">${Math.round(definition.recruitChance * 100)}%</span>`);
    }
    if (!details.length && !Object.keys(definition.finish || {}).length) return '';
    return `<div class="sidequest-completion"><strong>완료 보상</strong>
        <div class="sidequest-changes">${renderSidequestChanges(definition.finish)}</div>
        ${details.map(detail => `<p>${detail}</p>`).join('')}</div>`;
}

function renderSidequestSupportGuide(definition) {
    const details = [];
    if (definition.shortPowers) {
        details.push(`유리 인원이 편성된 전대로 판정하면 ${definition.shortPowers.length}회 전투로 단축됩니다.`);
    }
    if (definition.checkReduction) details.push(`유리 인원 편성 전대는 권장 전투력 <span class="sidequest-change negative">-${definition.checkReduction}</span>`);
    if (definition.alliedCost) details.push(`유리 인원 편성 시 매 진행 비용 ${renderSidequestChanges(definition.alliedCost, -1)}`);
    if (definition.alliedReward) details.push(`유리 인원 편성 시 매 진행 ${definition.replaceReward ? '보상 변경' : '추가 보상'} ${renderSidequestChanges(definition.alliedReward)}`);
    if (definition.shortcutCount) details.push(`유리 인원 ${definition.shortcutCount}명 이상 편성 시 즉시 완료됩니다.`);
    if (definition.supportCount) details.push(`유리 인원 ${definition.supportCount}명 이상 편성 시 완화됩니다.`);
    if (definition.instantSupport) details.push('유리 인원 편성 시 첫 조사로 완료됩니다.');
    if (definition.shortTurns) details.push(`유리 인원 편성 시 ${definition.shortTurns}단계로 단축됩니다.`);
    return details.map(detail => `<p class="sidequest-guide">${detail}</p>`).join('');
}

function renderSidequestList() {
    return `<section class="panel sidequest-panel"><div class="panel-header"><span class="panel-title">서브 퀘스트</span><span class="panel-subtitle">EPISODE 0${game.episode}</span></div>
        <div class="management-content record-list">${sidequestDefinitions.filter(isSidequestAvailableInEpisode).map(definition => {
            const state = getSidequestState(definition.id);
            const status = { available: '진행 가능', active: '진행 중', complete: '완료' }[state.status];
            const team = game.teams.find(entry => entry.id === state.teamId);
            return `<div class="record-card"><div class="record-card-top"><strong>${escapeHTML(definition.name)}</strong><span>${status}</span></div>
                <p>${renderSidequestScheduleSummary(definition, state, team)}</p>
                ${state.status !== 'available' ? `<p>진행 단계 · ${state.status === 'complete' ? '완료' : state.stage + '단계 완료'}</p>` : ''}
                ${state.status === 'active' ? `<p class="sidequest-guide">${getSidequestNextActionText(definition, state, team)}</p>` : ''}
                <small class="sidequest-guide">매 진행</small>
                <div class="sidequest-changes">${renderSidequestChanges(definition.cost, -1)}${renderSidequestChanges(definition.reward)}</div>
                ${renderSidequestCompletion(definition)}
                <button type="button" class="secondary-button" data-sidequest-open="${definition.id}">퀘스트 확인</button></div>`;
        }).join('')}</div></section>`;
}

function renderSidequestDetail(id) {
    const definition = sidequestDefinitions.find(entry => entry.id === id);
    if (!definition || !isSidequestAvailableInEpisode(definition)) return;
    const state = getSidequestState(id);
    const view = document.getElementById('page-view');
    const allies = getSidequestCharacterNames(definition.allies);
    const teams = game.teams.filter(team => game.characters.some(member => member.teamId === team.id));
    const selectedTeam = teams.find(team => team.id === state.teamId);
    const plan = getSidequestPlan(definition, state, selectedTeam);
    const schedule = getSidequestStageSchedule(definition, state, selectedTeam);
    const teamOptions = teams.map(team => `<option value="${team.id}" ${team.id === state.teamId ? 'selected' : ''}>${escapeHTML(team.name)} · 전투력 ${getOperationalTeamPower(team).total}${getSidequestAllies(definition, team).length ? ' · 유리 인원 편성' : ''}</option>`).join('');
    view.innerHTML = `<section class="panel" data-sidequest-detail="${definition.id}"><div class="panel-header"><span class="panel-title">${escapeHTML(definition.name)}</span><span class="panel-subtitle">SIDE QUEST</span></div>
        <div class="management-content sidequest-detail">
        <p>유리 인원 · ${escapeHTML(allies)}</p>
        <p data-sidequest-progress>진행 · ${Math.min(state.stage, schedule.length)} / ${schedule.length}턴 · ${state.status === 'complete' ? '완료' : state.status === 'active' ? '진행 중' : '진행 가능'}</p>
        <p class="sidequest-guide">${definition.autoProgress
            ? '자동 진행 퀘스트입니다. 다른 행동으로 턴이 지날 때 조사하며, 자원이 부족하면 보류됩니다.'
            : '퀘스트 확인으로 조사 또는 판정을 진행할 때마다 1턴을 사용합니다. 판정 실패 시 같은 단계에서 재시도합니다.'}</p>
        ${renderSidequestSupportGuide(definition)}
        ${state.status !== 'complete' ? `<label>투입 전대 <select data-sidequest-team><option value="">${definition.powers || definition.stageTraits ? '전대 선택' : '선택 안 함'}</option>${teamOptions}</select></label>
        ${definition.sigmaSolo && getSidequestSigma() ? `<label><input type="checkbox" data-sidequest-sigma ${state.solo ? 'checked' : ''}> 시그마 단독 조사</label>` : ''}
        <div data-sidequest-preview></div>
        ${state.status === 'available' ? '<button type="button" class="primary-button" data-sidequest-start>퀘스트 시작</button>'
            : plan.manual ? `<button type="button" class="primary-button" data-sidequest-step>${plan.requiresTeam ? '판정 진행' : '퀘스트 확인'}</button>`
            : '<p>일반 행동으로 턴이 진행될 때 자동으로 조사합니다. 자원이 부족하면 해당 단계는 보류됩니다.</p>'}` : ''}
        ${renderSidequestCompletion(definition)}
        ${state.status === 'complete' && definition.designated ? `<div><label>지정 영입 <select data-sidequest-recruit>${definition.allies.filter(value => typeof value === 'number').map(value => {
            const character = characterCatalog.find(entry => entry.id === value);
            return character ? `<option value="${value}" ${state.designatedIds.includes(value) || game.characters.some(member => member.id === value) ? 'disabled' : ''}>${escapeHTML(character.name)}</option>` : '';
        }).join('')}</select></label><button type="button" class="primary-button" data-sidequest-hire>정보 200으로 영입</button></div>` : ''}
        <button type="button" class="secondary-button" data-sidequest-back>출격으로</button></div></section>`;
    const select = view.querySelector('[data-sidequest-team]');
    const sigma = view.querySelector('[data-sidequest-sigma]');
    const update = () => {
        if (sigma) state.solo = sigma.checked;
        const team = teams.find(entry => entry.id === Number(select?.value) && select?.value);
        const current = getSidequestPlan(definition, state, team);
        const progress = view.querySelector('[data-sidequest-progress]');
        if (progress) {
            const length = getSidequestStageSchedule(definition, state, team).length;
            const status = state.status === 'complete' ? '완료' : state.status === 'active' ? '진행 중' : '진행 가능';
            progress.textContent = `진행 · ${Math.min(state.stage, length)} / ${length}턴 · ${status}`;
        }
        const missing = Object.entries(current.cost || {}).filter(([resource, amount]) => game.resources[resource] < amount);
        const preview = view.querySelector('[data-sidequest-preview]');
        if (preview) preview.innerHTML = `<p>${renderSidequestScheduleSummary(definition, state, team)}${current.supported ? ' · 유리 인원 적용' : ''}</p>
            ${renderSidequestStageTimeline(definition, state, team)}
            <p>${current.required ? '현재 권장 전투력 ' + current.required + ' · ' : ''}${current.trait ? escapeHTML(characterTraitLabels[current.trait]) + ' 체크 · ' : ''}${current.requiresTeam ? '직접 판정이 필요합니다.'
                : current.manual ? '퀘스트 확인으로 1턴 진행합니다.' : '다음 일반 행동으로 턴이 진행되면 자동 조사합니다.'}</p>
            ${missing.length ? `<p class="sidequest-change negative">필요 자원이 부족해 현재 단계는 보류됩니다.</p>` : ''}
            <small class="sidequest-guide">매 진행</small>
            <div class="sidequest-changes">${renderSidequestChanges(current.cost, -1)}${renderSidequestChanges(current.supported && definition.replaceReward ? definition.alliedReward : definition.reward)}${current.supported && !definition.replaceReward ? renderSidequestChanges(definition.alliedReward) : ''}</div>`;
    };
    select?.addEventListener('change', () => {
        if (state.status === 'active') {
            state.teamId = select.value ? Number(select.value) : null;
            renderSidequestDetail(id);
            return;
        }
        update();
    });
    sigma?.addEventListener('change', () => {
        if (state.status === 'active') {
            state.solo = sigma.checked;
            renderSidequestDetail(id);
            return;
        }
        update();
    });
    update();
    view.querySelector('[data-sidequest-start]')?.addEventListener('click', () => {
        state.status = 'active'; state.teamId = select?.value ? Number(select.value) : null;
        renderSidequestDetail(id);
    });
    view.querySelector('[data-sidequest-step]')?.addEventListener('click', () => {
        if (blockForUnresolvedFixedEvent()) return;
        const team = teams.find(entry => entry.id === Number(select?.value) && select?.value);
        const current = getSidequestPlan(definition, state, team);
        if (current.requiresTeam && !team && !current.sigmaSolo) {
            showActionToast('전대를 선택하세요', [{ label: '판정에 투입할 전대가 필요합니다.', amount: 0, unit: '' }]); return;
        }
        showTurnConfirm(definition.name, [{ label: '턴 진행', amount: 1, unit: '턴' }], () => {
            const changes = [];
            if (!progressSidequest(definition, state, team, changes)) {
                showActionToast('진행 불가', [{ label: '필요 자원이 부족합니다.', amount: 0, unit: '' }]); return;
            }
            state.teamId = team?.id ?? null;
            state.lastTurn = game.turn;
            advanceGameTurn();
            updateUI();
            renderSidequestDetail(id);
            if (changes.length) showActionToast(definition.name, changes);
        });
    });
    view.querySelector('[data-sidequest-hire]')?.addEventListener('click', () => {
        const target = Number(view.querySelector('[data-sidequest-recruit]')?.value);
        if (!definition.allies.includes(target) || state.designatedIds.includes(target)
            || game.characters.some(member => member.id === target) || game.resources.information < 200) return;
        const changes = [];
        recruitSidequestCharacter(target, changes);
        if (!changes.length) return;
        changeResource('information', -200);
        state.designatedIds.push(target);
        updateUI(); renderSidequestDetail(id);
        showActionToast('지정 영입 완료', changes);
    });
    view.querySelector('[data-sidequest-back]')?.addEventListener('click', renderSortie);
}
