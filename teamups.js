// 팀업은 한 인물이 여러 팀에 속할 수 있습니다.
const teamupDefinitions = [
    { name: '펜릴 소대', members: [3, 1, 2], power: 30 },
    { name: '알트 소대', members: [16, 49, 11, 18], power: 15, fullGreat: 5, fullFailure: -5 },
    { name: 'R7 비정규 순찰대', members: [25, 29, 50, 86], power: 15, fixedFailure: -5 },
    { name: '제 9호 기적심의회', members: [73, 99, 23, 161], check: -50, fullCheck: -100 },
    { name: '프리덤 라이더즈', members: [81, 47, 45, 10], fixedCheck: -25, checkAtTwo: -25, ownedPerTurn: { funds: 10, information: 10 } },
    { name: '델타 세븐', members: [27, 20, 31, 12], power: 20, fullSuccess: 10, fullGreat: 5 },
    { name: '조디악나이츠 블루시프트', members: [52, 84, 77, 87, 67], power: 20, great: 2 },
    { name: '프리드웬 기관', members: [66, 17, 22, 83], power: 15, leaderReward: { information: 10 } },
    { name: '알파트릭스 이노베이션', members: [6, 89, 78, 46, 80, 155], leaderReward: { funds: 10 } },
    { name: '프론티어', members: [41, 42, 44], power: 10 },
    { name: '데이마인 채굴4팀', members: [79, 43, 92], power: 10 },
    { name: '오피셜 서포트', members: [90, 91, 32], check: -5 },
    { name: '펜릴 전대', members: [4, 19, 96, 55], power: 20, great: 5 },
    { name: '하트베리', members: [9, 7, 8, 75, 51], leaderReward: { information: 15 } },
    { name: '메이슨 용병 사무소', members: [30, 56, 85], traitResource: 10 },
    { name: '화이트 래빗', members: [24, 179, 82], check: -10 },
    { name: '제 4 특별기동수사대', members: [5, 58], power: 15, fullCheck: -100 },
    { name: '델타 세븐 : 패스파인더', members: [14, 15, 168], power: 20, leaderReward: { eternium: 10 } },
    { name: '구 관리국 : 메이즈 전대', members: [28, 21], maze: true },
    { name: '히어로 특별육성반', members: [147, 148, 176], check: -15 },
    { name: '육익', members: [97, 94, 34], power: 25, fullGreat: 15, fullFailure: 5 },
    { name: '호라이즌 투자기금', members: [61, 74], reward: { funds: 15 } },
    { name: '호라이즌 파이낸스', members: [125] },
    { name: '스트레가', members: [122, 169, 177, 170], archivePerTurn: { funds: 15 } },
    { name: '나나하라 가문연합', members: [139, 138, 171, 140, 172, 152, 180], power: 25, teamPowerPercent: 0.02 },
    { name: 'ESPR', members: [132, 173], reward: { information: 20 } },
    { name: '플로라 메이드 서비스', members: [141, 178, 35, 142], teamPowerPercent: 0.05, leaderReward: { funds: 5 } },
    { name: '민병대', members: [174, 143, 144, 164], power: 50, check: -100 },
    { name: '제프티 바이오테크', members: [145, 150], power: 50, check: -100 },
    { name: '관리국 카운터 아카데미', members: [146, 175], power: 25, traitMultiplier: 1.5 },
    { name: '프론트 베이 샤크스', members: [151], leaderTraitMultiplier: 2 },
    { name: '그레모리 바', members: [153, 154], check: -150, reward: { funds: 10 } },
    { name: 'OZ', members: [156, 157, 165], check: -50, traitMultiplier: 1.3 },
    { name: '그로니아 보안국', members: [159, 166], failure: -5, fixedGreat: 10 },
    { name: '국경수비대', members: [130, 163, 162], ownedPowerPercent: 0.2, fullLeaderTraitMultiplier: 1.3, requiredLeaderId: 130 },
    { name: '발렌티누스 수도원', members: [167], reward: { funds: 10 } },
    { name: '서브컬처 연구회', members: [54, 60], check: -20 }
];

function getTeamupMemberId(id, definition) {
    if (definition.members.includes(id)) return id;
    const base = characterCatalog.find(character => character.awakeningFormId === id);
    return base && definition.members.includes(base.id) ? base.id : null;
}

function getCharacterTeamupNames(character) {
    return teamupDefinitions.filter(definition => getTeamupMemberId(character.id, definition) !== null)
        .map(definition => definition.name);
}

function getTeamupStates(members, owned = game.characters) {
    return teamupDefinitions.map(definition => {
        const matched = members.filter(member => getTeamupMemberId(member.id, definition) !== null);
        const count = new Set(matched.map(member => getTeamupMemberId(member.id, definition))).size;
        const ownedCount = new Set(owned.map(member => getTeamupMemberId(member.id, definition)).filter(id => id !== null)).size;
        const archiveCount = new Set((metaProgress.discoveredCharacterIds || [])
            .map(id => getTeamupMemberId(id, definition)).filter(id => id !== null)).size;
        return { definition, matched, count, full: count === definition.members.length,
            ownedFull: ownedCount === definition.members.length, archiveFull: archiveCount === definition.members.length };
    }).filter(state => state.count || state.definition.ownedPerTurn && state.ownedFull
        || state.definition.archivePerTurn && state.archiveFull);
}

function getTeamupPowerBonus(character, members) {
    let bonus = getTeamupStates(members).reduce((sum, state) => sum + (
        getTeamupMemberId(character.id, state.definition) !== null ? state.definition.power || 0 : 0
    ), 0);
    if (hasMazeLeadership(character, members)) {
        const pair = members.some(member => member.id === 68) && members.some(member => member.id === 72);
        if (pair && [68, 72].includes(character.id)) bonus += 50;
        else if (['soldier', 'mechanic'].includes(getCharacterUnitType(character))) bonus += 25;
    }
    return bonus;
}

function hasMazeLeadership(character, members) {
    const team = game.teams.find(entry => entry.id === character.teamId);
    return Boolean(team && members.some(member => [team.leaderId, team.deputyId].includes(member.id)
        && [21, 28, 136].includes(member.id)));
}

function applyTeamupRewards(team, changes) {
    for (const reward of getTeamupRewards(team)) {
        const resources = reward.resource ? [[reward.resource, reward.amount]] : [];
        if (reward.traitResource) {
            const { traitCounts } = getTeamLeadershipTraits(team);
            const mapping = { insight: 'information', negotiation: 'funds', handiness: 'eternium', management: 'funds', intelligence: 'information' };
            for (const [trait, resource] of Object.entries(mapping)) {
                const factor = getSortieTraitApplicationFactor(traitCounts, trait);
                if (factor) resources.push([resource, Math.floor(reward.traitResource * factor)]);
            }
        }
        for (const [resource, amount] of resources) {
            const before = game.resources[resource];
            changeResource(resource, amount);
            if (game.resources[resource] !== before) changes.push({
                label: reward.name + ' · ' + labelsForSortieResource(resource),
                amount: game.resources[resource] - before, section: '팀업 성과'
            });
        }
    }
}
function getTeamupModifiers(teams) {
    const result = { greatSuccessBonus: 0, failureReduction: 0, failureBonus: 0, successBonus: 0, checkReduction: 0 };
    teams.forEach(team => {
        const members = game.characters.filter(member => member.teamId === team.id);
        if (team.leaderId === 129) result.greatSuccessBonus += 10;
        getTeamupStates(members).forEach(({ definition: d, count, full, ownedFull }) => {
            result.greatSuccessBonus += (d.great || 0) * count + (full ? d.fullGreat || 0 : 0) + (d.fixedGreat || 0);
            const failure = (d.failure || 0) * count + (d.fixedFailure || 0) + (full ? d.fullFailure || 0 : 0);
            result.failureReduction += Math.max(0, -failure);
            result.failureBonus += Math.max(0, failure);
            result.successBonus += full ? d.fullSuccess || 0 : 0;
            result.checkReduction -= (d.check || 0) * count + (count ? d.fixedCheck || 0 : 0) + (full ? d.fullCheck || 0 : 0)
                + (ownedFull ? d.ownedCheck || 0 : 0) + (count >= 2 ? d.checkAtTwo || 0 : 0);
        });
    });
    return result;
}

function getTeamupRequiredPower(power, teams) {
    const aceTeams = teams.filter(team => game.characters.some(member => member.teamId === team.id && member.id === 121)).length;
    return Math.max(1, power - getTeamupModifiers(teams).checkReduction - 500 * aceTeams);
}

function getTeamupSortieChances(power, required, modifiers) {
    const baseFailure = power < required ? Math.ceil((required - power) / required * 100) : 0;
    const failure = Math.max(0, Math.min(100, baseFailure - modifiers.failureReduction
        + modifiers.failureBonus - (baseFailure ? modifiers.successBonus : 0)));
    const great = power >= required
        ? Math.max(0, Math.min(30, 100 - failure, Math.floor((power - required) / 30) * 10 + modifiers.greatSuccessBonus))
        : 0;
    return { failure, great, success: 100 - failure - great };
}

function getTeamupRewards(team) {
    const members = game.characters.filter(member => member.teamId === team.id);
    const rewards = [];
    getTeamupStates(members).forEach(({ definition: d, count, matched }) => {
        const led = matched.some(member => member.id === team.leaderId || member.id === team.deputyId);
        const resources = d.reward || (led ? d.leaderReward : null);
        if (resources) Object.entries(resources).forEach(([resource, amount]) => rewards.push({ name: d.name, resource, amount: amount * count }));
        if (d.traitResource) rewards.push({ name: d.name, traitResource: d.traitResource * count });
    });
    return rewards;
}

function applyTeamupTurnEffects() {
    getTeamupStates([]).forEach(({ definition, ownedFull, archiveFull }) => {
        const effects = ownedFull && definition.ownedPerTurn || archiveFull && definition.archivePerTurn;
        Object.entries(effects || {}).forEach(([resource, amount]) => changeResource(resource, amount));
    });
}

function getTeamupPowerPercent(members) {
    return getTeamupStates(members).reduce((sum, { definition, count, ownedFull }) =>
        sum + (definition.teamPowerPercent || 0) * count
            + (ownedFull ? definition.ownedPowerPercent || 0 : 0), 0);
}

function getTeamupTraitMultiplier(team) {
    if (!team) return 1;
    const members = game.characters.filter(member => member.teamId === team.id);
    let multiplier = 1;
    getTeamupStates(members).forEach(({ definition: d, matched, full }) => {
        if (!matched.length) return;
        multiplier *= d.traitMultiplier || 1;
        if (matched.some(member => [team.leaderId, team.deputyId].includes(member.id))) {
            multiplier *= d.leaderTraitMultiplier || 1;
        }
        if (full && team.leaderId === d.requiredLeaderId) multiplier *= d.fullLeaderTraitMultiplier || 1;
    });
    if (team.leaderId === 129) multiplier *= 1.5;
    return multiplier;
}
