// ========================================
// 게임 상태 관리
// ========================================

// BGM은 회차 진행과 별도로 관리하며, 경고 효과음의 볼륨에는 영향을 주지 않습니다.
const bgmTracks = {
    normal: 'audio/ALL_THIS_TIME.wav',
    replacer: 'audio/BLIZZARD_OF_STEEL.wav',
    arcadena: 'audio/SHADOWS_OF_MEMORY_(MR).mp3'
};
const bgmVolumeKey = 'counterEffectBgmVolume';
let bgmVolume = 0.5;
try {
    const storedVolume = localStorage.getItem(bgmVolumeKey);
    if (storedVolume !== null && Number.isFinite(Number(storedVolume))) {
        bgmVolume = Math.max(0, Math.min(1, Number(storedVolume)));
    }
} catch (_) { /* 저장소가 차단되면 현재 세션에서만 적용합니다. */ }
let bgmPlayer = null;
let currentBgm = null;

function resumeBgm() {
    if (!bgmPlayer || !currentBgm || !bgmPlayer.paused) return;
    const playback = bgmPlayer.play();
    playback?.catch(() => { /* 다음 사용자 입력에서 다시 시도합니다. */ });
}

function setBgm(track) {
    if (!track || !bgmTracks[track]) {
        currentBgm = null;
        if (bgmPlayer) {
            bgmPlayer.pause();
            bgmPlayer.removeAttribute('src');
            bgmPlayer.load();
        }
        return;
    }
    if (typeof Audio === 'undefined') return;
    if (!bgmPlayer) {
        bgmPlayer = new Audio();
        bgmPlayer.loop = true;
    }
    if (currentBgm !== track) {
        bgmPlayer.pause();
        currentBgm = track;
        bgmPlayer.src = bgmTracks[track];
        bgmPlayer.volume = bgmVolume;
    }
    resumeBgm();
}

function setBgmVolume(value) {
    bgmVolume = Math.max(0, Math.min(1, value));
    if (bgmPlayer) bgmPlayer.volume = bgmVolume;
    try { localStorage.setItem(bgmVolumeKey, String(bgmVolume)); } catch (_) {}
}

// 자동 재생을 차단한 브라우저에서는 다음 조작 시 재생을 재시도합니다.
document.addEventListener('pointerdown', resumeBgm, { passive: true });
document.addEventListener('keydown', resumeBgm);

function openAudioSettings() {
    let dialog = document.getElementById('audio-settings-dialog');
    if (!dialog) {
        dialog = document.createElement('dialog');
        dialog.id = 'audio-settings-dialog';
        dialog.className = 'audio-settings-dialog';
        dialog.setAttribute('aria-labelledby', 'audio-settings-title');
        dialog.innerHTML = `
            <div class="action-modal-kicker">SYSTEM SETTINGS</div>
            <h2 id="audio-settings-title">설정</h2>
            <label for="bgm-volume">BGM 볼륨 <output id="bgm-volume-value" for="bgm-volume"></output></label>
            <input id="bgm-volume" type="range" min="0" max="100" step="1">
            <button type="button" class="secondary-button" data-close-audio-settings>닫기</button>`;
        document.body.append(dialog);
        dialog.querySelector('input').addEventListener('input', event => {
            setBgmVolume(Number(event.target.value) / 100);
            dialog.querySelector('output').textContent = `${Math.round(bgmVolume * 100)}%`;
        });
        dialog.querySelector('[data-close-audio-settings]').addEventListener('click', () => dialog.close());
    }
    dialog.querySelector('input').value = String(Math.round(bgmVolume * 100));
    dialog.querySelector('output').textContent = `${Math.round(bgmVolume * 100)}%`;
    if (!dialog.open) dialog.showModal();
}

function createCharacterInstance(characterId, acquiredTurn = 1) {
    const definition = characterCatalog.find(character => character.id === characterId);
    if (!definition) return null;

    return {
        id: definition.id,
        name: definition.characterName || definition.name,
        rarity: definition.rarity,
        region: definition.region || null,
        squad: definition.squad || null,
        generic: false,
        nonCombat: Boolean(definition.nonCombat),
        teamId: null,
        acquiredTurn
    };
}

const EPISODE_TWO_OVERFLOW_TURNS = 50;

const game = {
    episode: 1,
    turn: 1,
    overflow: false,
    episodeTwoTurns: 0,
    replacerThreat: false,
    gameOver: false,
    raidWarningPlayed: false,
    hushinWarningPlayed: false,
    qliphothOpeningPlayed: false,
    raidEnding: false,

    resources: {
        funds: 0,
        eternium: 0,
        reputation: 0,
        information: 400,
        causality: 0,
        collapse: 0
    },

    maxResources: {
        funds: 1000,
        eternium: 1000,
        reputation: 1500,
        information: 1000
    },

    // 초기 관할 인물
    characters: initialCharacterIds.map(id => createCharacterInstance(id)).filter(Boolean),

    confirmedEvents: [],
    pendingConfirmedEvents: [],
    activeConfirmedEventId: null,
    randomEventSeenCounts: {},
    randomEventChosenChoices: {},
    eventFlags: {},
    activeEventEffects: [],
    discoveredDiveSites: [],

    // 생성된 전대
    teams: [],

    // 출격 기록
    operationRecords: [],
    selectedActiveOperationId: null,

    // 확보한 정보
    intelligence: [],

    // 특정 지역의 인재 영입 확률을 높여주는 정보 아이템
    recruitmentBoostItems: [],

    // 세계 기술 수준 및 연구 진행 상태
    technology: {
        level: 1,
        research: null
    }
};

const initialRunState = JSON.parse(JSON.stringify(game));

const worldMapLocations = [
    { id: 'chamber', name: '챔버', x: 17, y: 32 },
    { id: 'charade', name: '샤레이드', x: 53, y: 29 },
    { id: 'lotus', name: '로터스', x: 53, y: 47 },
    { id: 'ground-one', name: '그라운드 원', x: 75, y: 38 },
    { id: 'campamento', name: '캄파멘토', x: 29, y: 63 },
    { id: 'front-bay', name: '프론트 베이', x: 84, y: 75 },
    { id: 'random', name: '무작위 탐색', x: 20, y: 85 }
];

const metaStorageKey = 'counterEffectMetaProgressV1';
const headhuntTicketCosts = { SSR: 15, SR: 10, R: 5, N: 1, UR: 20 };
const headhuntRarities = ['UR', 'SSR', 'SR', 'R', 'N'];
const purificationUpgradeCosts = [10, 15, 20, 20, 20];
const metaProgressDefaults = {
    characterIdVersion: 4,
    deferredCharacterProgress: {},
    alterium: 0,
    completedRuns: 0,
    endedRuns: 0,
    tutorialSeen: false,
    upgrades: { funds: 0, eternium: 0, reputation: 0, information: 0, hope: 0, sigma: 0, purification: 0 },
    pendingPreservedCharacterId: null,
    headhuntTickets: { SSR: 0, SR: 0, R: 0, N: 0, UR: 0 },
    pendingHeadhuntIds: [],
    lastRunCharacterIds: [],
    discoveredCharacterIds: [],
    discoveredEventKeys: [],
    bondRecords: {},
    archiveUnlocks: [],
    archiveTicketsClaimedForRun: false,
    lastRunResult: null,
    lastRunAlterium: 0
};

function loadMetaProgress() {
    try {
        const raw = JSON.parse(localStorage.getItem(metaStorageKey) || 'null');
        const stored = migrateCharacterIds(raw);
        if (stored && stored !== raw) {
            try {
                localStorage.setItem(metaStorageKey, JSON.stringify(stored));
            } catch (error) {
                console.warn('변환한 인물 기록을 저장하지 못했습니다.', error);
            }
        }
        const headhuntTickets = Object.fromEntries(headhuntRarities.map(rarity => [
            rarity, Math.max(0, Math.floor(Number(stored?.headhuntTickets?.[rarity]) || 0))
        ]));
        const pendingHeadhuntIds = [...new Set([
            ...(Array.isArray(stored?.pendingHeadhuntIds) ? stored.pendingHeadhuntIds : []),
            ...(stored?.pendingPreservedCharacterId ? [stored.pendingPreservedCharacterId] : [])
        ].map(Number).filter(Number.isFinite))];
        return {
            ...metaProgressDefaults,
            ...(stored || {}),
            upgrades: { ...metaProgressDefaults.upgrades, ...(stored?.upgrades || {}) },
            headhuntTickets,
            pendingHeadhuntIds,
            bondRecords: stored?.bondRecords && typeof stored.bondRecords === 'object' && !Array.isArray(stored.bondRecords) ? stored.bondRecords : {},
            archiveUnlocks: Array.isArray(stored?.archiveUnlocks) ? stored.archiveUnlocks.filter(value => [20, 40, 60, 80, 100].includes(value)) : [],
            archiveTicketsClaimedForRun: stored?.archiveTicketsClaimedForRun === true,
            pendingPreservedCharacterId: null,
            lastRunCharacterIds: Array.isArray(stored?.lastRunCharacterIds) ? stored.lastRunCharacterIds : [],
            discoveredEventKeys: Array.isArray(stored?.discoveredEventKeys) ? [...new Set(stored.discoveredEventKeys.filter(key => typeof key === 'string'))] : [],
            discoveredCharacterIds: [...new Set([
                ...(Array.isArray(stored?.discoveredCharacterIds) ? stored.discoveredCharacterIds : []),
                ...(Array.isArray(stored?.lastRunCharacterIds) ? stored.lastRunCharacterIds : [])
            ].map(Number).filter(Number.isFinite))]
        };
    } catch (error) {
        console.warn('회차 데이터 저장소를 불러오지 못했습니다.', error);
        return JSON.parse(JSON.stringify(metaProgressDefaults));
    }
}

let metaProgress = loadMetaProgress();
let runActive = false;
let tutorialStepIndex = 0;
let activeMenuSection = 'home';
let observatoryBusy = false;
let observatoryTypeTimer = null;

const observatoryGrowthItems = [
    { key: 'funds', name: '성장 부스트 · 자금', resource: '자금', description: '새 세계선에서 사용할 초기 자금을 늘립니다.' },
    { key: 'eternium', name: '성장 부스트 · 이터니움', resource: '이터니움', description: '새 세계선에서 사용할 초기 이터니움을 늘립니다.' },
    { key: 'reputation', name: '성장 부스트 · 평판', resource: '평판', description: '새 세계선의 초기 평판을 높입니다.' },
    { key: 'information', name: '성장 부스트 · 정보', resource: '정보', description: '세계선 시작 시 보유하는 정보를 늘립니다.' }
];

const operationDifficultyLevels = [
    { level: 1, rank: 'E', requiredPower: 500, multiplier: 1.0, cost: 30 },
    { level: 2, rank: 'D', requiredPower: 1500, multiplier: 1.4, cost: 34 },
    { level: 3, rank: 'C', requiredPower: 2500, multiplier: 1.8, cost: 38 },
    { level: 4, rank: 'B', requiredPower: 3500, multiplier: 2.2, cost: 42 },
    { level: 5, rank: 'A', requiredPower: 4500, multiplier: 2.6, cost: 46 },
    { level: 6, rank: 'S', requiredPower: 6000, multiplier: 3.0, cost: 50 }
];

// 출격 비용은 보상 배율과 분리하며, 복수 자원 비용은 총비용을 비율대로 나눕니다.
function getSortieDifficultyCosts(baseCosts, difficulty) {
    const entries = Object.entries(baseCosts);
    const totalWeight = entries.reduce((sum, [, amount]) => sum + amount, 0);
    if (!totalWeight) return {};
    const budget = difficulty?.cost ?? operationDifficultyLevels[0].cost;
    let remaining = budget;
    return Object.fromEntries(entries.map(([resource, weight], index) => {
        const amount = index === entries.length - 1 ? remaining : Math.round(budget * weight / totalWeight);
        remaining -= amount;
        return [resource, amount];
    }));
}


const confirmedEventDefinitions = [
    {
        id: 'management-start',
        type: 'turn',
        source: '하이브컨트롤',
        title: '관리의 시작',
        body: [
            '관리를 시작합니다.',
            '세계의 붕괴를 막고 세상을 구하는 여정이 시작됩니다.',
            '붕괴를 막기 위해서는 수많은 인재와, 말도 안되는 확률을 이뤄낼 ‘인과’가 필요합니다. 인과율을 높여 세상의 붕괴를 막으십시오.'
        ],
        onConfirm() {
            if (!game.characters.some(person => person.id === managementStartCharacterId)) {
                const yumi = createCharacterInstance(managementStartCharacterId, game.turn);
                if (yumi) {
                    game.characters.push(yumi);
                    recordCharacterDiscovery(yumi);
                }
            }
            changeCausality(1);
            if (!metaProgress.tutorialSeen) {
                window.setTimeout(() => {
                    if (runActive && game.activeConfirmedEventId === null) openTutorial();
                }, 700);
            }
        },
        confirmationToast: {
            title: '유미나 영입 성공',
            changes: [
                { label: '관할 인물', amount: 1, unit: '명' },
                { label: '인과율', amount: 1, unit: '%' }
            ]
        }
    },
    {
        id: 'collapse-warning-5',
        type: 'collapse',
        source: '하이브컨트롤',
        collapseAt: 5,
        title: '[WARNING]',
        body: [
            '세계선의 붕괴율이 상승했습니다.',
            '무언가가 일어나고 있는 상황일 수 있습니다.',
            '유의하고 관찰할 필요가 있습니다.'
        ]
    },
    {
        id: 'episode-2-omen',
        episode: 2,
        type: 'collapse',
        source: '하이브컨트롤',
        collapseAt: 40,
        title: '징조',
        body: [
            '세계 각지에서 미증유의 이상 현상이 관측되고 있습니다.',
            '일련의 현상은 기존의 침식 재해와는 다른 양상을 보이고 있으며, 마왕의 개입 가능성이 제기되고 있습니다.',
            '세계간의 경계가 불안정해지고 있습니다.',
            '클리포트 게임의 개막이 임박한 것으로 판단됩니다.',
            '철저한 대비가 필요합니다.'
        ]
    },
    {
        id: 'episode-2-arcadena-warning',
        episode: 2,
        type: 'collapse',
        source: '하이브컨트롤',
        collapseAt: 50,
        title: '적대 차원 발견 - 제국 : 아르카데나',
        body: [
            '미확인 차원으로부터 적대 세력의 활동이 감지되었습니다.',
            '해당 차원이 마왕의 세력권에 속해 있을 가능성이 높습니다.',
            '상대 세력의 목적은 자세계의 재건으로 추측.',
            '양측 세계의 존속 양립 가능성 0.02%로 측정.',
            '클리포트 게임의 대비가 필요합니다.'
        ]
    },
    {
        id: 'episode-2-lucresia-battle',
        episode: 2,
        type: 'collapse',
        fixed: true,
        source: '하이브컨트롤',
        collapseAt: 60,
        title: '전초전 : 루크레시아',
        body: [
            '아르카데나 제국의 구원기사단이 무력 개입을 개시했습니다.',
            '적대 개체 식별 완료.',
            '구원기사단 소속, 부활의 성녀 루크레시아.',
            '클리포트 게임의 유리를 점하는 것을 목표로 한 선제공격으로 판단됩니다.',
            '즉각적인 대응이 필요합니다.',
            '권장 전투력 : 4500, 최대 전대 2개'
        ],
        combatCheck: {
            requiredPower: 4500,
            maxTeams: 2,
            causalityReward: 5,
            failureCollapse: 3,
            successMessage: '루크레시아와의 교전에서 승리했습니다.',
            failureMessage: '루크레시아와의 교전에서 패배했습니다. 붕괴 위험도가 상승합니다.'
        }
    },
    {
        id: 'episode-2-charlotte-battle',
        episode: 2,
        type: 'collapse',
        fixed: true,
        source: '하이브컨트롤',
        collapseAt: 65,
        title: '전초전 : 살롯 마르티네즈',
        body: [
            '구원기사단에 의해 노바급 리액터가 탈취되었습니다.',
            '적대 세력의 미확인 시설 가동 움직임을 감지.',
            '해당 시설에서 대규모 차원 변동이 관측되고 있습니다.',
            '적대 개체 식별명 - 샬롯 마르티네즈.',
            '차원 변동률이 통상적인 관측 범위를 벗어나고 있습니다.',
            '철저히 준비 후, 신속히 시설의 가동을 저지하십시오.'
        ],
        combatCheck: {
            requiredPower: 3000,
            maxTeams: 1,
            allowDefer: true,
            nextStageId: 'episode-2-hushin-battle',
            gameOverOnFailure: true,
            successMessage: '시설의 가동을 저지했습니다.',
            failureMessage: '시설의 가동을 저지하지 못했습니다.'
        }
    },
    {
        id: 'episode-2-hushin-battle',
        episode: 2,
        type: 'collapse',
        fixed: true,
        source: '하이브컨트롤',
        title: '허신 강림',
        body: [
            '시설의 파괴가 확인되었습니다.',
            '경고. 차원 변동의 임계점 돌파를 확인.',
            '현 세계의 물리법칙에 심각한 이상이 발생하고 있습니다.',
            '미확인 침식체 출현.',
            '개체 측정중...',
            '측정 완료.',
            '개체 분류 - 제 6종 신성침식체.',
            '개체 식별명 - 허신.',
            '세계선의 존속을 위협하는 개체입니다.',
            '최우선 섬멸 대상으로 지정합니다.'
        ],
        combatCheck: {
            requiredPower: 15000,
            maxTeams: 4,
            allowDefer: false,
            gameOverOnFailure: true,
            causalityReward: 5,
            successMessage: '허신을 섬멸했습니다.',
            failureMessage: '허신과의 교전에서 패배했습니다.'
        }
    },
    {
        id: 'episode-2-arcadena-war-first',
        episode: 2,
        type: 'collapse',
        fixed: true,
        source: '하이브컨트롤',
        collapseAt: 70,
        title: '전면전 : 구원 기사단',
        body: [
            '현 세계선과 아르카데나 간의 경계가 소실되고 있습니다.',
            '적대 차원으로부터 대규모 병력 이동이 감지.',
            '적대 세력 식별명 - 구원기사단',
            '마왕 네헤모트의 존재를 확인했습니다.',
            '클리포트 게임의 개막을 확인.',
            '양측 세계 존속의 양립 가능성, 0%로 재측정.',
            '현 시간부로 관리국의 모든 가용 전력을 동원합니다.',
            '연전이 시작됩니다. 출격 전대 편성을 확인하십시오.',
            '1차전 : 루크레시아 / 샬롯 마르티네즈 · 권장 전투력 12000 · 최대 전대 3개'
        ],
        combatCheck: {
            requiredPower: 12000, maxTeams: 3, allowDefer: true,
            nextStageId: 'episode-2-arcadena-war-second', gameOverOnFailure: true,
            causalityReward: 1,
            successMessage: '1차전에서 승리했습니다. 알렌 버밍엄이 전장에 진입합니다.',
            failureMessage: '1차전에서 패배했습니다. 관리국의 방어선이 붕괴합니다.'
        }
    },
    {
        id: 'episode-2-arcadena-war-second',
        episode: 2, type: 'collapse', fixed: true, source: '하이브컨트롤',
        title: '2차전 : 알렌 버밍엄',
        body: [
            '구원기사단의 후속 병력이 전장에 진입했습니다.',
            '적대 개체 식별명 - 알렌 버밍엄.',
            '권장 전투력 9000 · 최대 전대 2개',
            '연전이 진행 중입니다. 전투를 취소할 수 없습니다.'
        ],
        combatCheck: {
            requiredPower: 9000, maxTeams: 2, allowDefer: false,
            nextStageId: 'episode-2-arcadena-war-third', gameOverOnFailure: true,
            causalityReward: 2,
            successMessage: '알렌 버밍엄을 격퇴했습니다.',
            failureMessage: '알렌 버밍엄과의 교전에서 패배했습니다.'
        }
    },
    {
        id: 'episode-2-arcadena-war-third',
        episode: 2, type: 'collapse', fixed: true, source: '하이브컨트롤',
        title: '3차전 : 클라레스 엘 아르카데나',
        body: [
            '적대 개체 식별명 - 클라레스 엘 아르카데나.',
            '구원기사단의 핵심 전력이 접근하고 있습니다.',
            '권장 전투력 10000 · 최대 전대 2개',
            '연전이 진행 중입니다. 전투를 취소할 수 없습니다.'
        ],
        combatCheck: {
            requiredPower: 10000, maxTeams: 2, allowDefer: false,
            nextStageId: 'episode-2-arcadena-war-final', gameOverOnFailure: true,
            causalityReward: 2,
            successMessage: '클라레스 엘 아르카데나를 격퇴했습니다.',
            failureMessage: '클라레스 엘 아르카데나와의 교전에서 패배했습니다.'
        }
    },
    {
        id: 'episode-2-arcadena-war-final',
        episode: 2, type: 'collapse', fixed: true, source: '하이브컨트롤',
        title: '최종전 : 마왕 - 네헤모트 레이',
        body: [
            '구원기사단의 주요 전력 무력화를 확인했습니다.',
            '적대 차원의 최심부에서 막대한 규모의 침식파가 관측되고 있습니다.',
            '적대 개체 식별명: 마왕 네헤모트 - 레이.',
            '해당 개체의 무력화가 클리포트 게임의 종결을 위한 최종 조건으로 판단됩니다.',
            '관리국의 모든 인과는 이 순간을 위해 축적되었습니다.',
            '건투를 빕니다.',
            '권장 전투력 6500 · 최대 전대 1개'
        ],
        combatCheck: {
            requiredPower: 6500, maxTeams: 1, allowDefer: false, gameOverOnFailure: true,
            causalityReward: 5,
            successMessage: '마왕 네헤모트를 무력화했습니다. 클리포트 게임이 종결됩니다.',
            failureMessage: '네헤모트와의 최종 교전에서 패배했습니다.'
        }
    },
    {
        id: 'episode-1-overflow',
        type: 'turn',
        source: '하이브컨트롤',
        afterTurn: 40,
        title: '[OVERFLOW] 세계선 임계점 도달',
        body: [
            '세계선 안정화 한계를 넘어섰습니다.',
            '격리와 복구 절차가 연쇄적으로 밀리며 현재 대응 체계에 오버플로우가 발생했습니다.',
            '세계선이 흔들리기 시작합니다. 붕괴위험이 상승하고 있습니다. 대비가 필요합니다.'
        ]
    },
    {
        id: 'episode-2-overflow',
        type: 'turn',
        source: '하이브컨트롤',
        title: '[OVERFLOW] 세계선 임계점 도달',
        body: [
            '세계선 안정화 한계에 도달했습니다.',
            '격리와 복구 절차가 연쇄적으로 밀리며 현재 대응 체계에 오버플로우가 발생했습니다.',
            '세계선이 흔들리기 시작합니다. 붕괴위험이 상승하고 있습니다. 대비가 필요합니다.'
        ]
    },
    {
        id: 'replacer-knight-battle',
        type: 'collapse',
        fixed: true,
        source: '하이브컨트롤',
        collapseAt: 10,
        title: '리플레이서 나이트 교전',
        body: [
            '미확인 적대 생명체 리플레이서 나이트가 도시를 공격 중 입니다.',
            '최대 두 개의 전대를 사용하여 상대할 수 있습니다.',
            '전투 결과는 인과율의 흐름에 영향을 줄 수 있습니다. 실패시 붕괴 위험도가 크게 증가합니다.'
        ],
        combatCheck: {
            requiredPower: 1500,
            maxTeams: 2,
            causalityReward: 3,
            reputationReward: 50,
            failureCollapse: 7,
            successMessage: '리플레이서 나이트 격퇴에 성공했습니다. 인과율이 상승합니다.',
            failureMessage: '전투에 실패했습니다. 리플레이서 나이트가 방어선을 돌파했습니다.'
        }
    },
    {
        id: 'replacer-syndicate-warning',
        type: 'collapse',
        source: '하이브컨트롤',
        collapseAt: 15,
        title: '리플레이서 신디케이트',
        body: [
            '세계선에 위협을 가하는 조직이 감지되었습니다.',
            '세계선 붕괴 확률 99.38%로 상승이 확인되었습니다.',
            '대응 최우선 단계로 설정합니다.',
            '협상 및 교섭의 결렬을 확인. 무력대응의 준비가 필요합니다.',
            '전투를 준비를 강력히 권고합니다.'
        ]
    },
    {
        id: 'replacer-bishop-battle',
        type: 'collapse',
        fixed: true,
        source: '하이브컨트롤',
        collapseAt: 20,
        title: '리플레이서 비숍 교전',
        body: [
            '리플레이서 신디케이트의 상급 개체 리플레이서 비숍이 출현했습니다.',
            '최대 한 개의 전대를 사용하여 상대할 수 있습니다.',
            '전투 결과는 인과율의 흐름에 영향을 줄 수 있습니다. 실패시 붕괴 위험도가 크게 증가합니다.'
        ],
        combatCheck: {
            requiredPower: 1000,
            maxTeams: 1,
            causalityReward: 5,
            reputationReward: 50,
            failureCollapse: 7,
            successMessage: '리플레이서 비숍 격퇴에 성공했습니다. 인과율이 상승합니다.',
            failureMessage: '전투에 실패했습니다. 리플레이서 비숍이 방어선을 돌파했습니다.'
        }
    },
    {
        id: 'replacer-syndicate-war-first',
        type: 'collapse',
        fixed: true,
        source: '하이브컨트롤',
        collapseAt: 30,
        title: '전면전 : 리플레이서 신디케이트',
        body: [
            '리플레이서 신디케이트의 위치 특정에 성공했습니다.',
            '시급한 토벌을 권장합니다.',
            '연전이 될 예정입니다. 출격 전대 편성을 다시 확인하십시오.',
            '1차전: 리플레이서 나이트 / 리플레이서 비숍',
            '최대 4개 부대 기용 가능 · 권장 전투력 도합 5000',
            '1차전 승리 후에는 2차전과 최종전이 중단 없이 연달아 진행됩니다.'
        ],
        combatCheck: {
            requiredPower: 5000,
            maxTeams: 4,
            allowDefer: true,
            nextStageId: 'replacer-syndicate-war-queen',
            gameOverOnFailure: true,
            successMessage: '1차전 승리. 리플레이서 퀸이 교전에 합류합니다.',
            failureMessage: '1차전에서 패배했습니다. 관리국 방어선이 붕괴합니다.'
        }
    },
    {
        id: 'replacer-syndicate-war-queen',
        type: 'collapse',
        fixed: true,
        source: '하이브컨트롤',
        title: '2차전: 리플레이서 퀸',
        body: [
            '리플레이서 퀸이 전장에 진입했습니다.',
            '최대 2개 부대 기용 가능 · 권장 전투력 도합 3000',
            '연전이 진행 중입니다. 이 전투를 건너뛰거나 취소할 수 없습니다.'
        ],
        combatCheck: {
            requiredPower: 3000,
            maxTeams: 2,
            allowDefer: false,
            nextStageId: 'replacer-syndicate-war-king',
            gameOverOnFailure: true,
            successMessage: '2차전 승리. 최종 개체 리플레이서 킹이 모습을 드러냅니다.',
            failureMessage: '리플레이서 퀸에게 패배했습니다. 관리국 방어선이 붕괴합니다.'
        }
    },
    {
        id: 'replacer-syndicate-war-king',
        type: 'collapse',
        fixed: true,
        source: '하이브컨트롤',
        title: '최종전: 리플레이서 킹',
        body: [
            '리플레이서 신디케이트의 수장, 리플레이서 킹과 최종 교전을 시작합니다.',
            '최대 1개 부대 기용 가능 · 권장 전투력 도합 3000',
            '전투에서 패배하면 즉시 게임 오버입니다.'
        ],
        combatCheck: {
            requiredPower: 3000,
            maxTeams: 1,
            allowDefer: false,
            gameOverOnFailure: true,
            successEffects: [
                { resource: 'causality', amount: 10 },
                { resource: 'reputation', amount: 100 }
            ],
            successMessage: '리플레이서 킹을 격파했습니다. 관리국의 승리입니다.',
            failureMessage: '리플레이서 킹에게 패배했습니다. 관리국 방어선이 붕괴합니다.'
        }
    }
];

const initialConfirmedEventDefinitions = [...confirmedEventDefinitions];

const goodRandomEventDefinitions = [
    { title: '잔해 속 보급 상자', body: ['다이브 회수팀이 붕괴 잔해 사이에서 밀봉된 보급 상자를 발견했습니다. 내부 물자는 아직 온전합니다.'], choices: [{ label: '관리국 보급고로 이송한다', result: '회수 물자를 자금으로 전환했습니다.', effects: [{ resource: 'funds', amount: 30 }] }] },
    { title: '이터니움 맥동 안정화', body: ['정비반이 함선 외벽에 달라붙은 이터니움 결정의 흐름을 안정시켰습니다. 부산물을 조금 회수할 수 있습니다.'], choices: [{ label: '결정을 회수한다', result: '이터니움 결정 30을 확보했습니다.', effects: [{ resource: 'eternium', amount: 30 }] }] },
    { title: '샤레이드의 암시장 제보', body: ['샤레이드의 정보상이 붕괴 구역에서 발견된 물자의 거래를 제안했습니다. 관리국의 신속한 대응을 높이 평가하는 분위기입니다.'], choices: [{ label: '제보를 정식 거래로 전환한다', result: '자금과 평판을 얻었습니다.', effects: [{ resource: 'funds', amount: 20 }, { resource: 'reputation', amount: 10 }] }] },
    { title: '세계선 잔향 분석', body: ['분석팀이 오래된 세계선 기록에서 현재 붕괴와 연결되는 패턴을 찾아냈습니다. 불안정한 분기 하나를 봉합할 실마리도 확인했습니다.'], choices: [{ label: '분석 결과를 즉시 적용한다', result: '세계선 붕괴율이 감소했습니다.', effects: [{ resource: 'collapse', amount: -2 }, { resource: 'information', amount: 10 }] }] },
    { title: '프론트 베이의 감사 인사', body: ['프론트 베이 주민들이 관리국의 구호 활동에 감사를 전했습니다. 작은 기부금도 함께 전달했습니다.'], choices: [{ label: '감사 인사를 받아들인다', result: '평판과 자금을 얻었습니다.', effects: [{ resource: 'reputation', amount: 15 }, { resource: 'funds', amount: 10 }] }] },
    { title: '폐쇄된 연구실의 자료', body: ['캄파멘토 외곽의 연구실에서 보존 상태가 양호한 연구 자료를 발견했습니다. 장비에 남은 이터니움도 회수할 수 있습니다.'], choices: [{ label: '자료와 장비를 회수한다', result: '정보와 이터니움을 확보했습니다.', effects: [{ resource: 'information', amount: 20 }, { resource: 'eternium', amount: 10 }] }] },
    { title: '챔버의 긴급 수송 계약', body: ['챔버의 민간 수송선이 위험 구역을 통과하는 관리국의 물자 운송을 도왔습니다. 계약 정산금이 도착했습니다.'], choices: [{ label: '계약을 마무리한다', result: '자금 30을 확보했습니다.', effects: [{ resource: 'funds', amount: 30 }] }] },
    { title: '구조 신호로 맺어진 인연', body: ['구조 요청을 보낸 인물 한 명이 자발적으로 관리국에 합류했습니다. 현장 인력의 사기도 올랐습니다.'], choices: [{ label: '합류를 환영한다', result: '평판이 올랐습니다.', effects: [{ resource: 'reputation', amount: 20 }] }] },
    { title: '안전 구역의 확장', body: ['함선 승무원들이 주변의 불안정 지점을 정리해 안전 구역을 넓혔습니다. 붕괴 파동이 잠시 잦아들었습니다.'], choices: [{ label: '안정화 장치를 가동한다', result: '세계선 붕괴율이 2% 감소했습니다.', effects: [{ resource: 'collapse', amount: -2 }] }] },
    { title: '폐기 함선의 동력 코어', body: ['회수팀이 표류하던 구형 함선에서 아직 작동하는 동력 코어를 분리했습니다.'], choices: [{ label: '코어를 함선에 연결한다', result: '이터니움 30을 확보했습니다.', effects: [{ resource: 'eternium', amount: 30 }] }] },
    { title: '복구된 민간 통신망', body: ['통신반이 끊겼던 민간 통신망 일부를 복구했습니다. 시민들은 관리국의 대응을 확인하고 신뢰를 보냈습니다.'], choices: [{ label: '통신망을 공익 채널로 운영한다', result: '평판과 정보를 얻었습니다.', effects: [{ resource: 'reputation', amount: 15 }, { resource: 'information', amount: 10 }] }] },
    { title: '로터스의 정제 설비', body: ['로터스의 정제 설비가 예상보다 효율적으로 가동되어 잉여 자원을 관리국에 넘겼습니다. 정제 라인을 일정 기간 관리국 우선으로 돌릴 수도 있습니다.'], choices: [{ label: '잉여분을 인수한다', result: '자금 20과 이터니움 10을 얻었습니다.', effects: [{ resource: 'funds', amount: 20 }, { resource: 'eternium', amount: 10 }] }] },
    { title: '인과율 관측의 작은 성과', body: ['관측팀이 한 분기에서 반복되던 불길한 징후가 약해진 것을 확인했습니다. 희미하지만 유용한 단서도 확보했습니다.'], choices: [{ label: '관측 기록을 보존한다', result: '붕괴율이 낮아지고 정보를 얻었습니다.', effects: [{ resource: 'collapse', amount: -1 }, { resource: 'information', amount: 15 }] }] },
    { title: '구호 물자 공동 배분', body: ['여러 생존자 집단이 보유 물자를 공동 배분하기로 했습니다. 관리국의 중재 덕분에 일부 물자가 남았습니다.'], choices: [{ label: '남은 물자를 인수한다', result: '자금 15와 평판 10을 얻었습니다.', effects: [{ resource: 'funds', amount: 15 }, { resource: 'reputation', amount: 10 }] }] },
    { title: '함선 정비의 뜻밖의 절약', body: ['정비반이 재사용 가능한 부품을 찾아 예정된 정비 비용을 줄였습니다. 절약분을 일시 수입으로 받거나 예비 부품 회수 절차를 지속할 수 있습니다.'], choices: [{ label: '절약분을 예산에 편입한다', result: '자금 25를 확보했습니다.', effects: [{ resource: 'funds', amount: 25 }] }] },
    { title: '기록 보관소의 봉인 문서', body: ['오래된 관리국 보관소의 봉인이 풀렸습니다. 문서에는 붕괴 전조를 판별하는 유용한 기록이 남아 있습니다.'], choices: [{ label: '문서를 분석한다', result: '정보를 얻고 붕괴율을 낮췄습니다.', effects: [{ resource: 'information', amount: 20 }, { resource: 'collapse', amount: -1 }] }] },
    { title: '현장 인력의 모범 사례', body: ['한 전대가 민간인을 안전하게 대피시키고 작전 구역을 정돈했습니다. 사례가 알려지며 관리국에 대한 신뢰가 높아졌습니다.'], choices: [{ label: '성과를 공식 기록으로 남긴다', result: '평판 20을 얻었습니다.', effects: [{ resource: 'reputation', amount: 20 }] }] },
    { title: '유물 발견!', body: ['전대가 다이브 중 유물을 발견했습니다. 분석 장비와 회수팀을 더 투입하면 큰 성과를 기대할 수 있지만, 유물 반응이 불안정합니다.'], choices: [{ label: '자금 15를 투자해 정밀 회수를 시도한다', result: '정밀 회수 판정이 끝났습니다.', previewText: '자금 15 소모 · 성공 시 이터니움·정보 / 실패 시 붕괴율 상승', effects: [], probabilityCheck: { baseChance: 80, collapsePenaltyPerPoint: 0.4, costs: [{ resource: 'funds', amount: -15 }], successMessage: '유물을 안전하게 회수해 분석 자료를 확보했습니다.', failureMessage: '유물이 불안정하게 반응해 일부 기록이 손상됐습니다.', successEffects: [{ resource: 'eternium', amount: 30 }, { resource: 'information', amount: 25 }], failureEffects: [{ resource: 'collapse', amount: 2 }] } }, { label: '소형 표본만 안전하게 채취한다', result: '위험을 피하고 소량의 분석 정보를 확보했습니다.', effects: [{ resource: 'information', amount: 10 }] }] },
    { title: '무사 귀환한 탐사조', body: ['연락이 끊겼던 탐사조가 무사히 귀환했습니다. 이들은 발견한 소형 금고와 현장 기록을 함께 가져왔습니다.'], choices: [{ label: '귀환을 환영하고 보고를 받는다', result: '자금과 정보를 얻었습니다.', effects: [{ resource: 'funds', amount: 15 }, { resource: 'information', amount: 15 }] }] },
    { title: '연쇄 붕괴의 조기 차단', body: ['하이브컨트롤이 인접 분기에서 연쇄 붕괴의 징후를 포착했습니다. 선제 조치로 파급을 줄일 수 있습니다.'], choices: [{ label: '안정화 절차를 승인한다', result: '붕괴율이 2% 감소하고 평판이 올랐습니다.', effects: [{ resource: 'collapse', amount: -2 }, { resource: 'reputation', amount: 10 }] }] }
];

const neutralRandomEventDefinitions = [
    { title: '정체불명의 구조 신호', body: ['붕괴 구역 경계에서 반복되는 구조 신호가 포착됐습니다. 발신지는 불분명하지만 오래된 민간 주파수 형식입니다.'], choices: [{ label: '자금 10을 들여 신호를 분석한다', result: '분석 비용과 정보 확보가 맞물렸습니다.', effects: [{ resource: 'funds', amount: -10 }, { resource: 'information', amount: 10 }] }, { label: '정보 10을 제공하고 현장팀을 보낸다', result: '현장 대응 비용을 줄이고 자금을 회수했습니다.', effects: [{ resource: 'information', amount: -10 }, { resource: 'funds', amount: 10 }] }] },
    { title: '표류 화물의 소유권 확인', body: ['표류 중인 화물선이 발견됐습니다. 소유권 기록과 적재 목록은 일부만 남아 있어 처리 방침을 정해야 합니다.'], choices: [{ label: '자금 15을 들여 감정한다', result: '감정 비용만큼 자료 가치가 확인됐습니다.', effects: [{ resource: 'funds', amount: -15 }, { resource: 'information', amount: 15 }] }, { label: '정보 15을 제공해 화물을 정리한다', result: '자료를 사용해 정리 비용을 줄였습니다.', effects: [{ resource: 'information', amount: -15 }, { resource: 'funds', amount: 15 }] }] },
    { title: '캄파멘토의 물자 교환 제안', body: ['캄파멘토 주민 대표가 관리국과 물자 교환을 제안했습니다. 양쪽 모두 필요한 물품이 다릅니다.'], choices: [{ label: '이터니움 10을 자금 10과 교환한다', result: '물자 교환을 마쳤습니다.', effects: [{ resource: 'eternium', amount: -10 }, { resource: 'funds', amount: 10 }] }, { label: '자금 10을 이터니움 10과 교환한다', result: '물자 교환을 마쳤습니다.', effects: [{ resource: 'funds', amount: -10 }, { resource: 'eternium', amount: 10 }] }] },
    { title: '항로 사용료 협의', body: ['민간 항로 관리자가 안전 통로의 사용료를 제시했습니다. 결제 수단은 자금이나 에너지로 선택할 수 있습니다.'], choices: [{ label: '자금 10으로 통행권을 산다', result: '항로 사용료를 지불했습니다.', effects: [{ resource: 'funds', amount: -10 }, { resource: 'eternium', amount: 10 }] }, { label: '이터니움 10으로 비용을 정산한다', result: '항로 사용료를 지불했습니다.', effects: [{ resource: 'eternium', amount: -10 }, { resource: 'funds', amount: 10 }] }] },
    { title: '이름 없는 세계선 기록', body: ['출처가 지워진 기록 매체가 회수됐습니다. 분석에는 정보 인력이나 현장 예산 중 하나를 배정해야 합니다.'], choices: [{ label: '자금 10을 분석 인력에 배정한다', result: '자원 배분을 마쳤습니다.', effects: [{ resource: 'funds', amount: -10 }, { resource: 'information', amount: 10 }] }, { label: '정보 10을 투입해 직접 해독한다', result: '자원 배분을 마쳤습니다.', effects: [{ resource: 'information', amount: -10 }, { resource: 'funds', amount: 10 }] }] },
    { title: '중립 세력의 관측 요청', body: ['한 중립 세력이 관리국의 관측 장비를 잠시 빌려 달라고 요청했습니다. 장비 사용료는 자금으로 지급하겠다고 합니다.'], choices: [{ label: '이터니움 10을 사용해 장비를 운송한다', result: '장비 대여를 진행했습니다.', effects: [{ resource: 'eternium', amount: -10 }, { resource: 'reputation', amount: 10 }] }, { label: '평판 10을 담보로 장비를 맡긴다', result: '장비 대여를 진행했습니다.', effects: [{ resource: 'reputation', amount: -10 }, { resource: 'eternium', amount: 10 }] }] },
    { title: '폐쇄 구역의 경계선 조정', body: ['현장 지휘관과 민간 대표가 폐쇄 구역의 경계선을 조정해 달라고 요청했습니다. 조사 인력과 보급품 중 하나를 재배치해야 합니다.'], choices: [{ label: '정보 10을 현장 조사에 쓴다', result: '배정 자원을 현장에 투입했습니다.', effects: [{ resource: 'information', amount: -10 }, { resource: 'reputation', amount: 10 }] }, { label: '평판 10을 사용해 주민 조사를 맡긴다', result: '배정 자원을 현장에 투입했습니다.', effects: [{ resource: 'reputation', amount: -10 }, { resource: 'information', amount: 10 }] }] },
    { title: '정비 부품의 상호 대여', body: ['다른 함선에서 정비 부품 대여를 요청했습니다. 대여료는 같은 가치의 예비 자원으로 받을 수 있습니다.'], choices: [{ label: '이터니움 15를 받고 자금 15 상당의 부품을 빌려준다', result: '부품 대여를 기록했습니다.', effects: [{ resource: 'funds', amount: -15 }, { resource: 'eternium', amount: 15 }] }, { label: '자금 15를 받고 이터니움 부품을 빌려준다', result: '부품 대여를 기록했습니다.', effects: [{ resource: 'eternium', amount: -15 }, { resource: 'funds', amount: 15 }] }] },
    { title: '현장 보고서의 상반된 진술', body: ['같은 사건을 다룬 두 보고서의 진술이 서로 다릅니다. 한쪽 자료를 대조에 쓰면 다른 자료는 보존할 수 있습니다.'], choices: [{ label: '정보 10을 대조 작업에 사용한다', result: '자료를 교차 검증했습니다.', effects: [{ resource: 'information', amount: -10 }, { resource: 'reputation', amount: 10 }] }, { label: '평판 10을 걸고 증언을 다시 확인한다', result: '자료를 교차 검증했습니다.', effects: [{ resource: 'reputation', amount: -10 }, { resource: 'information', amount: 10 }] }] },
    { title: '불안정한 기상 관측', body: ['경계 구역의 기상 값이 일정하지 않습니다. 추가 보급을 보내거나 관측 자료를 현장에 넘길 수 있습니다.'], choices: [{ label: '자금 10을 보내 관측을 연장한다', result: '현장 자원을 재배치했습니다.', effects: [{ resource: 'funds', amount: -10 }, { resource: 'information', amount: 10 }] }, { label: '정보 10을 공유하고 보급 비용을 돌려받는다', result: '현장 자원을 재배치했습니다.', effects: [{ resource: 'information', amount: -10 }, { resource: 'funds', amount: 10 }] }] }
];

neutralRandomEventDefinitions.forEach(event => {
    event.choices.push({
        label: '추가 개입 없이 상황을 관찰한다',
        result: '별도의 자원 변동 없이 상황을 기록했습니다.',
        effects: []
    });
});

const badRandomEventDefinitions = [
    // 자원으로 위기 억제 (8)
    { title: '그라운드 원 외곽 방벽 균열', body: ['그라운드 원 방벽에 새 균열이 생겼습니다. 보강을 서두르지 않으면 안전 구역이 줄어듭니다.'], choices: [{ label: '자금 20으로 방벽을 보강한다', result: '방벽을 보강해 균열 확산을 막았습니다.', effects: [{ resource: 'funds', amount: -20 }] }, { label: '외곽 구역을 포기한다', result: '안전 구역이 축소되어 붕괴율이 상승했습니다.', effects: [{ resource: 'collapse', amount: 2 }] }] },
    { title: '귀환선에 남은 오염 잔류물', body: ['귀환선 적재실에서 다이브 오염 반응이 발견됐습니다. 정화 장치를 가동해야 합니다.'], choices: [{ label: '이터니움 15로 정화 장치를 가동한다', result: '오염을 격리했지만 이터니움을 소모했습니다.', effects: [{ resource: 'eternium', amount: -15 }] }, { label: '적재실을 봉인하지 않고 운항한다', result: '오염이 주변 공간에 번져 붕괴율이 상승했습니다.', effects: [{ resource: 'collapse', amount: 2 }] }] },
    { title: '동력로의 불규칙 공명', body: ['함선 동력로의 공명이 점점 커지고 있습니다. 정비를 미루면 주변 항로까지 흔들릴 수 있습니다.'], choices: [{ label: '자금 20을 긴급 정비에 쓴다', result: '진동을 억제했지만 정비 예산을 지출했습니다.', effects: [{ resource: 'funds', amount: -20 }] }, { label: '다음 교대까지 정비를 미룬다', result: '공명이 확산되어 붕괴율이 상승했습니다.', effects: [{ resource: 'collapse', amount: 2 }] }] },
    { title: '피난 구역의 통제선 붕괴', body: ['피난민이 통제선을 넘어 위험 구역으로 몰리고 있습니다. 대피 안내를 재정비해야 합니다.'], choices: [{ label: '평판 10을 써 민간 안내단을 조직한다', result: '대피 흐름을 정리했지만 평판을 소모했습니다.', effects: [{ resource: 'reputation', amount: -10 }] }, { label: '통제선을 철수한다', result: '피난 구역이 불안정해져 붕괴율이 상승했습니다.', effects: [{ resource: 'collapse', amount: 2 }] }] },
    { title: '분기 기록의 연쇄 손상', body: ['여러 기록 매체가 동시에 손상되어 붕괴 전후의 정보를 잃을 위기에 놓였습니다.'], choices: [{ label: '정보 20을 복구 분석에 투입한다', result: '기록 일부를 복구했지만 정보를 소모했습니다.', effects: [{ resource: 'information', amount: -20 }] }, { label: '손상된 기록을 폐기한다', result: '기록 손상이 인접 분기로 번져 붕괴율이 상승했습니다.', effects: [{ resource: 'collapse', amount: 2 }] }] },
    { title: '저장고의 이터니움 역맥동', body: ['저장고의 결정 흐름이 역전되며 폭주 직전까지 치솟았습니다. 안정화에 추가 동력이 필요합니다.'], choices: [{ label: '이터니움 20을 안정화 장치에 재투입한다', result: '저장고를 안정시켰지만 이터니움을 소모했습니다.', effects: [{ resource: 'eternium', amount: -20 }] }, { label: '저장고를 비우고 격리한다', result: '격리 과정에서 공간 변동이 커져 붕괴율이 상승했습니다.', effects: [{ resource: 'collapse', amount: 3 }] }] },
    { title: '샤레이드 항로의 구조 신호 단절', body: ['샤레이드 항로를 지나던 선박의 신호가 끊겼습니다. 수색대를 보내면 운항 예산이 필요합니다.'], choices: [{ label: '자금 20으로 수색대를 파견한다', result: '선박 신호를 확보했지만 수색 예산을 지출했습니다.', effects: [{ resource: 'funds', amount: -20 }] }, { label: '항로를 폐쇄하고 수색을 중단한다', result: '항로 불안정이 주변 분기로 번져 붕괴율이 상승했습니다.', effects: [{ resource: 'collapse', amount: 2 }] }] },
    { title: '봉쇄 구역의 코어 재점화', body: ['폐쇄한 구역에서 코어 잔류 반응이 다시 살아났습니다. 재봉쇄 장비를 투입해야 합니다.'], choices: [{ label: '이터니움 15로 봉쇄 장비를 가동한다', result: '잔류 코어를 다시 봉쇄했지만 이터니움을 소모했습니다.', effects: [{ resource: 'eternium', amount: -15 }] }, { label: '구역을 그대로 방치한다', result: '잔류 반응이 확산되어 붕괴율이 상승했습니다.', effects: [{ resource: 'collapse', amount: 2 }] }] },

    // 위험 감수형 대응 (5)
    { title: '과부하 코어 회수 제안', body: ['불안정한 다이브 구역에서 고출력 코어가 발견됐습니다. 회수에 성공하면 큰 보상을 얻지만, 붕괴율이 높을수록 실패 위험이 커집니다.'], choices: [{ label: '이터니움 20을 투입해 회수를 시도한다', result: '고위험 코어 회수 판정이 끝났습니다.', previewText: '이터니움 20 소모 · 성공 시 자금·정보 / 실패 시 붕괴율 상승', effects: [], probabilityCheck: { baseChance: 80, collapsePenaltyPerPoint: 0.5, costs: [{ resource: 'eternium', amount: -20 }], successMessage: '코어를 안전하게 회수했습니다.', failureMessage: '코어가 불안정해 회수에 실패했습니다.', successEffects: [{ resource: 'funds', amount: 55 }, { resource: 'information', amount: 20 }], failureEffects: [{ resource: 'collapse', amount: 3 }] } }, { label: '회수 제안을 거절한다', result: '위험 구역을 봉쇄하고 추가 손실을 피했습니다.', effects: [{ resource: 'collapse', amount: 1 }] }] },
    { title: '검은 파형의 역추적', body: ['관측 장비가 여러 분기를 가로지르는 검은 파형을 포착했습니다. 분석 자료를 투입하면 근원을 찾을 수 있지만 추적 중 균열을 자극할 수 있습니다.'], choices: [{ label: '정보 10을 투입해 파형을 추적한다', result: '파형 추적 판정이 끝났습니다.', previewText: '정보 10 소모 · 성공 시 정보·평판 / 실패 시 붕괴율 상승', effects: [], probabilityCheck: { baseChance: 75, collapsePenaltyPerPoint: 0.5, costs: [{ resource: 'information', amount: -10 }], successMessage: '파형의 근원을 찾아 분석 자료를 확보했습니다.', failureMessage: '파형이 역류해 추적에 실패했습니다.', successEffects: [{ resource: 'information', amount: 30 }, { resource: 'reputation', amount: 10 }], failureEffects: [{ resource: 'collapse', amount: 3 }] } }, { label: '추적을 포기하고 관측을 중단한다', result: '추적은 중단했지만 불안정 지점이 남아 붕괴율이 상승했습니다.', effects: [{ resource: 'collapse', amount: 1 }] }] },
    { title: '표류 함선의 강제 재기동', body: ['폐기된 함선의 동력로가 간헐적으로 반응합니다. 강제 재기동에 성공하면 남은 적재물을 확보할 수 있습니다.'], choices: [{ label: '이터니움 15로 강제 재기동을 시도한다', result: '함선 재기동 판정이 끝났습니다.', previewText: '이터니움 15 소모 · 성공 시 자금·정보 / 실패 시 붕괴율 상승', effects: [], probabilityCheck: { baseChance: 70, collapsePenaltyPerPoint: 0.5, costs: [{ resource: 'eternium', amount: -15 }], successMessage: '함선을 재기동해 적재물을 회수했습니다.', failureMessage: '동력로가 역류해 함선을 회수하지 못했습니다.', successEffects: [{ resource: 'funds', amount: 40 }, { resource: 'information', amount: 15 }], failureEffects: [{ resource: 'collapse', amount: 4 }] } }, { label: '함선을 봉인하고 철수한다', result: '회수 기회를 포기했지만 붕괴율이 소폭 상승했습니다.', effects: [{ resource: 'collapse', amount: 1 }] }] },
    { title: '침식 구역 표본 회수', body: ['침식이 진행 중인 구역에서 희귀 표본이 확인됐습니다. 표본 가치가 높지만 회수팀이 균열에 노출됩니다.'], choices: [{ label: '자금 15를 투입해 회수팀을 보낸다', result: '침식 표본 회수 판정이 끝났습니다.', previewText: '자금 15 소모 · 성공 시 정보·이터니움 / 실패 시 붕괴율 상승', effects: [], probabilityCheck: { baseChance: 65, collapsePenaltyPerPoint: 0.6, costs: [{ resource: 'funds', amount: -15 }], successMessage: '회수팀이 표본을 안전하게 가져왔습니다.', failureMessage: '회수팀이 철수하며 침식이 주변으로 번졌습니다.', successEffects: [{ resource: 'information', amount: 35 }, { resource: 'eternium', amount: 10 }], failureEffects: [{ resource: 'collapse', amount: 4 }] } }, { label: '표본을 포기하고 구역을 봉쇄한다', result: '표본을 포기했지만 추가 붕괴를 막지는 못했습니다.', effects: [{ resource: 'collapse', amount: 1 }] }] },
    { title: '연쇄 분기의 역봉합 시도', body: ['인접 분기들이 서로를 끌어당기며 붕괴가 연쇄될 조짐입니다. 역봉합에 성공하면 파급을 줄일 수 있지만 실패하면 균열이 더 커집니다.'], choices: [{ label: '이터니움 25를 투입해 역봉합한다', result: '역봉합 판정이 끝났습니다.', previewText: '이터니움 25 소모 · 성공 시 붕괴율·평판 개선 / 실패 시 붕괴율 상승', effects: [], probabilityCheck: { baseChance: 65, collapsePenaltyPerPoint: 0.5, costs: [{ resource: 'eternium', amount: -25 }], successMessage: '연쇄 분기를 역봉합해 파급을 억제했습니다.', failureMessage: '봉합이 역류해 연쇄 붕괴가 더 심해졌습니다.', successEffects: [{ resource: 'collapse', amount: -3 }, { resource: 'reputation', amount: 15 }], failureEffects: [{ resource: 'collapse', amount: 5 }] } }, { label: '가장 가까운 분기만 격리한다', result: '확산 범위는 좁혔지만 일부 붕괴를 감수했습니다.', effects: [{ resource: 'collapse', amount: 2 }] }] },

    // 다른 피해 감수형 대응 (4)
    { title: '좌초한 민간 대피선', body: ['대피선이 불안정한 분기 사이에 좌초했습니다. 예산을 써 구조선을 보내거나, 구조 지연으로 신뢰를 잃을 수 있습니다.'], choices: [{ label: '자금 20으로 구조선을 보낸다', result: '대피선을 구조했지만 자금을 소모했습니다.', effects: [{ resource: 'funds', amount: -20 }] }, { label: '구조선을 보내지 않는다', result: '대피가 늦어져 평판이 하락했습니다.', effects: [{ resource: 'reputation', amount: -15 }] }] },
    { title: '방어막 순환 공백', body: ['방어막이 일정한 간격으로 꺼지고 있습니다. 예비 동력을 전환하거나 복구 비용을 아껴 다른 부문에 부담을 넘길 수 있습니다.'], choices: [{ label: '이터니움 20으로 예비 동력을 연결한다', result: '방어막을 유지했지만 이터니움을 소모했습니다.', effects: [{ resource: 'eternium', amount: -20 }] }, { label: '자금 25를 써 임시 회로를 우회 설치한다', result: '방어막은 유지했지만 정비 예산이 줄었습니다.', effects: [{ resource: 'funds', amount: -25 }] }] },
    { title: '대응 브리핑의 신뢰 손상', body: ['서로 다른 분기의 보고가 공개되어 관리국 발표에 혼선이 생겼습니다. 자료를 다시 검증하거나 신뢰 하락을 감수해야 합니다.'], choices: [{ label: '정보 15를 써 보고서를 재검증한다', result: '오류를 바로잡았지만 정보를 소모했습니다.', effects: [{ resource: 'information', amount: -15 }] }, { label: '정정 발표를 미룬다', result: '불신이 퍼져 평판이 하락했습니다.', effects: [{ resource: 'reputation', amount: -15 }] }] },
    { title: '수습팀의 피로 누적', body: ['장기간 교대 없이 활동한 수습팀이 임무 중단을 요청했습니다. 회복 장비를 제공하거나 예산을 돌려 다른 수습조를 투입할 수 있습니다.'], choices: [{ label: '이터니움 15로 회복 장비를 보낸다', result: '수습팀을 안정시켰지만 이터니움을 소모했습니다.', effects: [{ resource: 'eternium', amount: -15 }] }, { label: '자금 20으로 대체 인력을 고용한다', result: '현장 인력을 교체했지만 자금을 소모했습니다.', effects: [{ resource: 'funds', amount: -20 }] }] },

    // 캐릭터·기술 조건부 대응 (3)
    {
        title: '침식체의 위장 신호',
        body: ['적성 반응이 민간 구조 신호와 같은 주파수로 위장되어 있습니다. 잘못 대응하면 현장 구역이 침식에 노출됩니다.'],
        buildChoices() {
            const choices = [
                { label: '자금 20으로 신호 검증팀을 보낸다', result: '신호를 확인했지만 자금을 소모했습니다.', effects: [{ resource: 'funds', amount: -20 }] },
                { label: '구조 신호를 차단하고 구역을 봉쇄한다', result: '현장 대응이 늦어져 붕괴율이 상승했습니다.', effects: [{ resource: 'collapse', amount: 2 }] }
            ];
            if (game.characters.some(character => character.id === 21)) {
                choices.push({ label: '알렉스가 위장 패턴을 식별한다', result: '알렉스가 침식체의 신호를 가려내 추가 피해를 막았습니다.', previewText: '알렉스 보유 시 등장 · 자원 소모 없음', effects: [{ resource: 'collapse', amount: -1 }] });
            }
            return choices;
        }
    },
    {
        title: '균열 너머의 저격 반응',
        body: ['균열 너머에서 관리국의 움직임에 맞춰 저격 반응이 발생합니다. 사격 지점을 특정하지 못하면 현장 대응이 계속 지연됩니다.'],
        buildChoices() {
            const choices = [
                { label: '정보 15를 투입해 사격 경로를 분석한다', result: '사격 경로를 분석했지만 정보를 소모했습니다.', effects: [{ resource: 'information', amount: -15 }] },
                { label: '전대를 철수시키고 대응을 중단한다', result: '철수 과정에서 붕괴율이 상승했습니다.', effects: [{ resource: 'collapse', amount: 2 }] }
            ];
            if (game.characters.some(character => character.id === 28)) {
                choices.push({ label: '류드밀라가 사격 지점을 역추적한다', result: '류드밀라가 공격 지점을 제압해 현장 압박을 낮췄습니다.', previewText: '류드밀라 보유 시 등장 · 자원 소모 없음', effects: [{ resource: 'collapse', amount: -2 }, { resource: 'reputation', amount: 5 }] });
            }
            return choices;
        }
    },
    {
        title: '역류하는 해금 데이터',
        body: ['기술 네트워크의 데이터가 역류하며 주변 장비까지 오작동을 일으킵니다. 강제 정지나 상위 안정화 프로토콜이 필요합니다.'],
        buildChoices() {
            const choices = [
                { label: '정보 20으로 네트워크를 강제 정지한다', result: '네트워크를 정지했지만 정보를 소모했습니다.', effects: [{ resource: 'information', amount: -20 }] },
                { label: '장비를 분리하고 역류를 감수한다', result: '역류가 주변 분기로 번져 붕괴율이 상승했습니다.', effects: [{ resource: 'collapse', amount: 3 }] }
            ];
            if (game.technology.level >= 2) {
                choices.push({ label: 'T2 안정화 프로토콜을 가동한다', result: '해금된 안정화 기술로 역류를 차단했습니다.', previewText: '기술 T2 이상 시 등장 · 자원 소모 없음', effects: [{ resource: 'collapse', amount: -2 }] });
            }
            return choices;
        }
    }
];

const goodRandomEventAlternateChoices = [
    { label: '회수품을 현장 인력에게 나눈다', result: '현장 인력의 신뢰를 얻었습니다.', effects: [{ resource: 'reputation', amount: 15 }] },
    { label: '결정을 연구용으로 보관한다', result: '연구 자료와 정보를 확보했습니다.', effects: [{ resource: 'information', amount: 15 }] },
    { label: '제보자에게 정식 사례금을 지급한다', result: '제보자와 신뢰를 쌓고 정보를 얻었습니다.', effects: [{ resource: 'information', amount: 15 }, { resource: 'reputation', amount: 5 }] },
    { label: '안정화 기록을 연구 자료로 남긴다', result: '붕괴 분석 정보를 확보했습니다.', effects: [{ resource: 'information', amount: 20 }] },
    { label: '감사 성금을 구조 기금에 보탠다', result: '평판과 자금을 얻었습니다.', effects: [{ resource: 'reputation', amount: 10 }, { resource: 'funds', amount: 10 }] },
    { label: '자료 사본을 연구 기관과 교환한다', result: '정보와 평판을 얻었습니다.', effects: [{ resource: 'information', amount: 15 }, { resource: 'reputation', amount: 5 }] },
    { label: '수송선에 추가 보급품을 제공한다', result: '협력 관계가 좋아져 평판이 올랐습니다.', effects: [{ resource: 'reputation', amount: 15 }] },
    { label: '합류자의 구조 활동을 지원한다', result: '자금 20을 확보했습니다.', effects: [{ resource: 'funds', amount: 20 }] },
    { label: '안전 구역의 부산물을 회수한다', result: '이터니움을 확보했습니다.', effects: [{ resource: 'eternium', amount: 20 }] },
    { label: '코어 설계 자료를 분석한다', result: '정보 20을 확보했습니다.', effects: [{ resource: 'information', amount: 20 }] },
    { label: '복구망의 잉여 대역을 계약에 활용한다', result: '자금 20을 얻었습니다.', effects: [{ resource: 'funds', amount: 20 }] },
    { label: '정제 라인을 관리국 우선으로 3턴간 돌린다', result: '정제 설비가 한동안 관리국 분석을 지원합니다.', effects: [], previewText: '3턴간 정보 +5 / 턴', turnEffect: { name: '로터스 정제 라인 우선권', durationTurns: 3, effects: [{ resource: 'information', amount: 5 }] } },
    { label: '관측 장비를 보강한다', result: '정보와 이터니움을 확보했습니다.', effects: [{ resource: 'information', amount: 10 }, { resource: 'eternium', amount: 10 }] },
    { label: '현장 인력 한 명에게 정식 합류를 권한다', result: '현장 인력이 관리국에 합류했습니다.', recruitRandomCharacter: true, effects: [] },
    { label: '예비 부품 회수 절차를 3턴간 유지한다', result: '정비반의 회수 절차가 한동안 추가 수입을 만듭니다.', effects: [], previewText: '3턴간 자금 +5 / 턴', turnEffect: { name: '예비 부품 회수 절차', durationTurns: 3, effects: [{ resource: 'funds', amount: 5 }] } },
    { label: '문서의 일부를 공개해 신뢰를 얻는다', result: '평판 15를 얻었습니다.', effects: [{ resource: 'reputation', amount: 15 }] },
    { label: '모범 사례를 교육 자료로 정리한다', result: '정보 15를 확보했습니다.', effects: [{ resource: 'information', amount: 15 }] },
    { label: '경매에서 판매하도록 한다', result: '자금 20을 얻었습니다.', effects: [{ resource: 'funds', amount: 20 }] },
    { label: '귀환한 탐사조원에게 합류를 제안한다', result: '탐사조원 한 명이 관리국에 합류했습니다.', recruitRandomCharacter: true, effects: [] },
    { label: '관측 데이터를 추가 분석한다', result: '정보 20을 확보했습니다.', effects: [{ resource: 'information', amount: 20 }] }
];

goodRandomEventDefinitions.forEach((event, index) => {
    event.choices.push(goodRandomEventAlternateChoices[index]);
});

const rescueSignalEvent = goodRandomEventDefinitions.find(
    event => event.title === '구조 신호로 맺어진 인연'
);
if (rescueSignalEvent) {
    rescueSignalEvent.body = [
        '붕괴 구역에서 구조 신호가 들어왔습니다. 현장팀은 발신자를 안전하게 데려올 수 있지만, 신원을 확인할 수 있는 정보는 제한적입니다.'
    ];
    rescueSignalEvent.choices = [
        {
            label: '발신자를 관리국으로 영입한다',
            result: '구조 신호의 발신자가 관리국에 합류했습니다.',
            recruitRandomCharacter: true,
            effects: []
        },
        {
            label: '구조 활동을 지원해 평판을 높인다',
            result: '구조 활동에 대한 지원으로 관리국 평판이 올랐습니다.',
            effects: [{ resource: 'reputation', amount: 20 }]
        }
    ];
}

const archiveDocumentEvent = goodRandomEventDefinitions.find(event => event.title === '기록 보관소의 봉인 문서');
if (archiveDocumentEvent) {
    archiveDocumentEvent.buildChoices = () => {
        const choices = [...archiveDocumentEvent.choices];
        if (game.technology.level >= 2) {
            choices.push({
                label: 'T2 해독 기술로 봉인문서를 복원한다',
                result: '해금된 기술로 손상된 기록까지 복원했습니다.',
                previewText: '기술 T2 이상 시 등장 · 정보 +15, 붕괴율 -1%',
                effects: [{ resource: 'information', amount: 15 }, { resource: 'collapse', amount: -1 }]
            });
        }
        return choices;
    };
}

const fieldMeritEvent = goodRandomEventDefinitions.find(event => event.title === '현장 인력의 모범 사례');
if (fieldMeritEvent) {
    fieldMeritEvent.buildChoices = () => {
        const choices = [...fieldMeritEvent.choices];
        if (game.characters.some(character => character.id === 97)) {
            choices.push({
                label: '이지수에게 민간 대피 브리핑을 맡긴다',
                result: '이지수가 현장을 안정시켜 주민 신뢰와 보급을 확보했습니다.',
                previewText: '이지수 보유 시 등장 · 평판 +10, 자금 +10',
                effects: [{ resource: 'reputation', amount: 10 }, { resource: 'funds', amount: 10 }]
            });
        }
        return choices;
    };
}

goodRandomEventDefinitions.push({
    title: '붕괴 구역 구조 작전',
    body: ['붕괴 구역 한복판에서 민간인 구조 요청이 확인됐습니다. 구조팀을 보내면 상당한 성과를 얻을 수 있지만, 현장 붕괴율이 높을수록 성공 가능성은 낮아집니다.'],
    choices: [
        {
            label: '자금 15를 투입해 구조 작전을 승인한다',
            result: '구조 작전 판정이 끝났습니다.',
            previewText: '성공 시 자금·평판 획득 / 실패 시 붕괴율 상승',
            effects: [],
            probabilityCheck: {
                baseChance: 80,
                collapsePenaltyPerPoint: 0.5,
                costs: [{ resource: 'funds', amount: -15 }],
                successMessage: '구조 작전에 성공했습니다.',
                failureMessage: '구조 작전이 실패해 현장 수습이 필요해졌습니다.',
                successEffects: [
                    { resource: 'funds', amount: 35 },
                    { resource: 'reputation', amount: 15 }
                ],
                failureEffects: [{ resource: 'collapse', amount: 2 }]
            }
        },
        {
            label: '안전한 원격 지원만 제공한다',
            result: '구조 요청 지역에 기본 지원 물자를 전달했습니다.',
            effects: [{ resource: 'funds', amount: -10 }, { resource: 'reputation', amount: 5 }]
        }
    ]
});

goodRandomEventDefinitions.push({
    title: '새로운 다이브 좌표',
    body: ['하이브컨트롤이 기존 항로와 연결된 안정 구간을 발견했습니다. 이 좌표를 확보하면 별도의 다이브 출격 기회를 열 수 있습니다.'],
    condition: () => !game.discoveredDiveSites.some(site => site.id === 'sealed-relay'),
    choices: [
        {
            label: '좌표를 작전 지도에 등록한다',
            result: '새로운 다이브 장소를 확보했습니다.',
            effects: [{ resource: 'information', amount: 15 }],
            discoverDiveSite: {
                id: 'sealed-relay',
                name: '봉인된 중계 구역',
                rewards: { eternium: 70, information: 20 }
            }
        },
        {
            label: '좌표 데이터를 연구소에 넘긴다',
            result: '좌표 분석 자료를 확보했습니다.',
            effects: [{ resource: 'information', amount: 30 }]
        }
    ]
});

neutralRandomEventDefinitions.push({
    title: '미확인 카운터와의 접촉',
    body: ['신원 확인이 되지 않은 카운터가 관리국 채널에 접촉했습니다. 경계는 필요하지만, 대화를 이어가면 새로운 인재를 영입할 기회가 될 수 있습니다.'],
    choices: [
        {
            label: '신원 확인을 거쳐 영입을 제안한다',
            result: '접촉한 인물이 관리국에 합류했습니다.',
            recruitRandomCharacter: true,
            effects: []
        },
        {
            label: '협력 관계만 맺고 평판을 쌓는다',
            result: '카운터와의 협력 관계가 형성됐습니다.',
            effects: [{ resource: 'reputation', amount: 15 }]
        }
    ]
});

neutralRandomEventDefinitions.push({
    title: '현장 봉쇄 긴급 작전',
    body: ['불안정 구역의 봉쇄선이 무너지고 있습니다. 전대를 투입해야 합니다. 붕괴율은 성공 가능성을 낮추고, 편성된 인원의 전투력은 작전 성과에 영향을 줍니다.'],
    condition: () => game.teams.some(team => game.characters.some(character => character.teamId === team.id)),
    buildChoices() {
        const teams = game.teams.filter(team => game.characters.some(character => character.teamId === team.id));
        const teamChoices = teams.map(team => {
            const members = game.characters.filter(character => character.teamId === team.id);
            const power = getOperationalTeamPower(team).total;
            return {
                label: `${team.name} 투입 · 전투력 ${power}`,
                result: '긴급 작전 판정이 끝났습니다.',
                previewText: '성공 시 자금·평판 획득 / 실패 시 자원 손실과 붕괴율 상승',
                effects: [],
                probabilityCheck: {
                    teamId: team.id,
                    baseChance: 80,
                    collapsePenaltyPerPoint: 0.5,
                    successMessage: `${team.name}가 봉쇄 작전에 성공했습니다.`,
                    failureMessage: `${team.name}가 작전 중 후퇴했습니다.`,
                    successEffects: [
                        { resource: 'funds', amount: 30 },
                        { resource: 'reputation', amount: 15 }
                    ],
                    failureEffects: [
                        { resource: 'eternium', amount: -10 },
                        { resource: 'collapse', amount: 2 }
                    ]
                }
            };
        });
        teamChoices.push({
            label: '전대 투입을 보류한다',
            result: '봉쇄선이 밀려 붕괴율이 상승했습니다.',
            effects: [{ resource: 'collapse', amount: 1 }]
        });
        return teamChoices;
    }
});

goodRandomEventDefinitions.push({
    title: '유미나의 현장 보고',
    body: ['유미나가 이전 구조 작전에서 확보한 기록의 후속 좌표를 찾아냈습니다. 자료를 정리하면 세계선 흔적을 더 조사할 수 있습니다.'],
    condition: () => game.characters.some(character => character.id === managementStartCharacterId)
        && !game.eventFlags.yuminaReportResolved,
    choices: [
        {
            label: '기록을 함께 분석한다',
            result: '유미나의 자료에서 새로운 단서를 확인했습니다.',
            effects: [{ resource: 'information', amount: 20 }],
            setEventFlags: { yuminaReportResolved: true },
            followUpEvent: {
                title: '보고서의 두 번째 좌표',
                body: ['보고서에 적힌 좌표는 폐기된 관리국 중계소를 가리킵니다. 안쪽에서 구조 신호가 반복되고 있습니다.'],
                choices: [
                    {
                        label: '중계소를 조사한다',
                        result: '중계소 자료를 확보하고 붕괴 흔적을 안정시켰습니다.',
                        effects: [{ resource: 'information', amount: 15 }, { resource: 'collapse', amount: -1 }]
                    },
                    {
                        label: '자료를 보존하고 위치를 봉쇄한다',
                        result: '위험을 피하고 작전 자금을 확보했습니다.',
                        effects: [{ resource: 'funds', amount: 20 }]
                    }
                ]
            }
        },
        {
            label: '보고서를 기록 보관소에 넘긴다',
            result: '자료는 보존됐지만 후속 조사는 보류했습니다.',
            effects: [{ resource: 'reputation', amount: 10 }],
            setEventFlags: { yuminaReportResolved: true }
        }
    ]
});

goodRandomEventDefinitions.push({
    title: '발견된 다이브 좌표의 구조 요청',
    body: ['미확인 다이브 구역에서 구조 신호가 반복 수신됩니다. 좌표는 안정적이지 않아 오래 기다릴 수 없지만, 회수 작전 기회로 이어질 수 있습니다.'],
    choices: [
        {
            label: '좌표를 작전 기록에 등록한다',
            result: '기간 한정 다이브 작전이 등록됐습니다.',
            effects: [],
            createActiveOperation: { type: 'dive' }
        },
        {
            label: '좌표 정보만 분석한다',
            result: '좌표 분석 정보를 확보했습니다.',
            effects: [{ resource: 'information', amount: 20 }]
        }
    ]
});

goodRandomEventDefinitions.push({
    title: '캄파멘토 기술자의 합류 제안',
    eventGroup: 'recruitment',
    body: ['캄파멘토의 통신 기술자가 관리국의 장비 복구 소식을 듣고 협력을 제안했습니다. 현장 인력으로 합류시키거나, 복구 지식을 넘겨받을 수 있습니다.'],
    choices: [
        { label: '관리국에 정식 합류를 권한다', result: '기술자가 관리국에 합류했습니다.', recruitRandomCharacter: true, effects: [] },
        { label: '기술 문서를 제공받는다', result: '통신 복구 정보를 확보했습니다.', effects: [{ resource: 'information', amount: 20 }] }
    ]
});

goodRandomEventDefinitions.push({
    title: '중계 코어 재가동 투자',
    eventGroup: 'investment',
    body: ['폐기된 중계 코어가 짧은 신호를 내보냅니다. 안정화 자원을 투입하면 주변 함선의 보급품을 회수할 수 있지만, 역류 위험도 있습니다.'],
    choices: [
        { label: '정보 15를 투입해 재가동한다', result: '중계 코어 재가동 판정이 끝났습니다.', previewText: '정보 15 소모 · 성공 시 이터니움·자금 / 실패 시 붕괴율 상승', effects: [], probabilityCheck: { baseChance: 75, collapsePenaltyPerPoint: 0.4, costs: [{ resource: 'information', amount: -15 }], successMessage: '중계 코어가 안정적으로 작동해 보급품을 회수했습니다.', failureMessage: '코어가 역류해 주변 분기가 흔들렸습니다.', successEffects: [{ resource: 'eternium', amount: 30 }, { resource: 'funds', amount: 20 }], failureEffects: [{ resource: 'collapse', amount: 2 }] } },
        { label: '신호만 기록하고 철수한다', result: '안전하게 코어 신호의 자료를 확보했습니다.', effects: [{ resource: 'information', amount: 10 }] }
    ]
});

goodRandomEventDefinitions.push({
    title: '폐기된 관측소의 재기동',
    eventGroup: 'continuation',
    condition: () => !game.eventFlags.observatoryRestartResolved,
    body: ['폐기된 관측소에서 간헐적인 전력 신호가 확인됐습니다. 전력을 복구하면 이전 관측 기록의 후속 데이터를 찾을 수 있습니다.'],
    choices: [
        { label: '관측소 전력을 복구한다', result: '관측소에서 후속 기록을 수신했습니다.', effects: [{ resource: 'funds', amount: -10 }], setEventFlags: { observatoryRestartResolved: true }, followUpEvent: { title: '재기동 뒤의 데이터', body: ['복구된 기록에는 인접 분기의 안정 좌표가 남아 있습니다. 관측소를 통해 자료를 더 모으거나 좌표를 항로 기록에 넘길 수 있습니다.'], choices: [{ label: '자료를 분석한다', result: '후속 기록을 분석해 정보를 얻었습니다.', effects: [{ resource: 'information', amount: 20 }, { resource: 'collapse', amount: -1 }] }, { label: '좌표를 항로 기록에 넘긴다', result: '자료 제공 대가를 받았습니다.', effects: [{ resource: 'funds', amount: 20 }] }] } },
        { label: '관측소 위치를 봉쇄한다', result: '관측소를 봉쇄하고 추가 접근을 막았습니다.', effects: [{ resource: 'reputation', amount: 5 }], setEventFlags: { observatoryRestartResolved: true } }
    ]
});

goodRandomEventDefinitions.push({
    title: '샤레이드 선착장의 기록',
    eventGroup: 'continuation',
    condition: () => !game.eventFlags.charadeLedgerResolved,
    body: ['샤레이드 선착장 관리자가 관리국에 맡긴 화물 장부를 발견했습니다. 장부의 출처를 확인하면 거래 기록의 뒷부분도 찾을 수 있습니다.'],
    choices: [
        { label: '장부를 대조한다', result: '누락된 거래 기록을 찾아냈습니다.', effects: [{ resource: 'information', amount: 10 }], setEventFlags: { charadeLedgerResolved: true }, followUpEvent: { title: '장부에 남은 인수자', body: ['장부의 마지막 거래처가 관리국 지원을 기다리고 있습니다. 회수한 물자를 나누거나 정식 계약으로 마무리할 수 있습니다.'], choices: [{ label: '지원 물자를 전달한다', result: '현장 인력의 신뢰를 얻었습니다.', effects: [{ resource: 'reputation', amount: 15 }] }, { label: '계약 정산을 요청한다', result: '계약 자금을 확보했습니다.', effects: [{ resource: 'funds', amount: 25 }] }] } },
        { label: '장부를 봉인 보관한다', result: '장부를 보존해 이후 조사에 대비했습니다.', effects: [{ resource: 'information', amount: 5 }], setEventFlags: { charadeLedgerResolved: true } }
    ]
});

goodRandomEventDefinitions.push({
    title: '프론트 베이의 응답 지연',
    eventGroup: 'continuation',
    condition: () => !game.eventFlags.frontBayReplyResolved,
    body: ['프론트 베이에서 보낸 구호 요청의 응답이 끊겼습니다. 신호 기록은 남아 있어 교신을 복구하면 상황을 확인할 수 있습니다.'],
    choices: [
        { label: '통신반을 보내 응답을 복구한다', result: '프론트 베이에서 후속 요청이 도착했습니다.', effects: [{ resource: 'funds', amount: -10 }], setEventFlags: { frontBayReplyResolved: true }, followUpEvent: { title: '프론트 베이의 후속 요청', body: ['현지 대표가 안전 구역의 물자 배치를 요청합니다. 주민 대피를 지원하거나, 남은 보급품을 관리국이 정리할 수 있습니다.'], choices: [{ label: '대피 물자를 우선 배정한다', result: '주민들의 신뢰와 협조를 얻었습니다.', effects: [{ resource: 'reputation', amount: 15 }, { resource: 'collapse', amount: -1 }] }, { label: '잉여 보급품을 인수한다', result: '보급품을 관리국 자산으로 전환했습니다.', effects: [{ resource: 'funds', amount: 20 }] }] } },
        { label: '기록을 보존하고 대기한다', result: '신호 기록을 보존하고 다음 교신을 기다립니다.', effects: [{ resource: 'information', amount: 5 }], setEventFlags: { frontBayReplyResolved: true } }
    ]
});

goodRandomEventDefinitions.push({
    title: '블랙박스의 서명 패턴',
    eventGroup: 'conditional',
    body: ['회수한 블랙박스에는 지워진 작전 서명이 남아 있습니다. 서명 분석을 통해 장비가 반응하는 조건을 확인할 수 있습니다.'],
    choices: [
        { label: '기본 기록을 분석한다', result: '블랙박스의 기본 기록을 복원했습니다.', effects: [{ resource: 'information', amount: 10 }] },
        { label: '자료를 보관소에 넘긴다', result: '기록을 보존하고 관리국 신뢰를 얻었습니다.', effects: [{ resource: 'reputation', amount: 5 }] }
    ],
    buildChoices() {
        const choices = [...this.choices];
        if (game.characters.some(character => character.id === 95)) {
            choices.push({ label: '엘리스가 서명 패턴을 판독한다', result: '엘리스가 블랙박스의 숨겨진 기록을 복원했습니다.', previewText: '엘리스 보유 시 등장 · 정보 +20, 평판 +10', effects: [{ resource: 'information', amount: 20 }, { resource: 'reputation', amount: 10 }] });
        }
        return choices;
    }
});

goodRandomEventDefinitions.push({
    title: '안정화 프로토콜의 빈칸',
    eventGroup: 'conditional',
    body: ['하이브컨트롤의 안정화 프로토콜에서 처리되지 않은 데이터 구간이 발견됐습니다. 기본 분석은 가능하지만 상위 해금 기술이 있으면 더 깊은 보상을 얻을 수 있습니다.'],
    choices: [
        { label: '기본 데이터만 복원한다', result: '누락 데이터 일부를 복원했습니다.', effects: [{ resource: 'information', amount: 15 }] },
        { label: '복구 기록을 저장한다', result: '프로토콜 기록을 안전하게 보존했습니다.', effects: [{ resource: 'funds', amount: 10 }] }
    ],
    buildChoices() {
        const choices = [...this.choices];
        if (game.technology.level >= 3) {
            choices.push({ label: 'T3 프로토콜로 전체 구간을 봉합한다', result: '상위 기술이 데이터 역류를 막고 분기 안정화에 기여했습니다.', previewText: '기술 T3 이상 시 등장 · 붕괴율 -2%, 정보 +15', effects: [{ resource: 'collapse', amount: -2 }, { resource: 'information', amount: 15 }] });
        }
        return choices;
    }
});

goodRandomEventDefinitions.push({
    title: '관리국 예비 동력 배분',
    eventGroup: 'persistent',
    body: ['함선 정비반이 사용하지 않는 보조 동력의 재배치 계획을 제출했습니다. 제한된 기간 동안 자금 수입이나 안정화 장치 효율을 높일 수 있습니다.'],
    choices: [
        { label: '보조 동력을 보급 회로에 3턴간 연결한다', result: '보급 회로가 3턴 동안 추가 자금을 확보합니다.', previewText: '3턴간 자금 +5 / 턴', effects: [], turnEffect: { name: '보조 동력 보급 회로', durationTurns: 3, effects: [{ resource: 'funds', amount: 5 }] } },
        { label: '안정화 장치에 2턴간 우선 배분한다', result: '보조 동력이 2턴 동안 붕괴 파동을 억제합니다.', previewText: '2턴간 붕괴율 -1% / 턴', effects: [], turnEffect: { name: '안정화 장치 우선 배분', durationTurns: 2, effects: [{ resource: 'collapse', amount: -1 }] } }
    ]
});

goodRandomEventDefinitions.push({
    title: '관측망 밖의 다이브 좌표',
    eventGroup: 'special-operation',
    condition: () => !game.discoveredDiveSites.some(site => site.id === 'outer-observatory'),
    body: ['관측망 사각에서 짧은 공간 굴절이 포착됐습니다. 좌표를 등록하면 관리국이 접근할 수 있는 별도 다이브 구역이 열립니다.'],
    choices: [
        { label: '좌표를 출격 지도에 등록한다', result: '관측망 밖 다이브 장소를 확보했습니다.', effects: [{ resource: 'information', amount: 10 }], discoverDiveSite: { id: 'outer-observatory', name: '관측망 외곽 잔해지대', rewards: { eternium: 60, information: 25 } } },
        { label: '좌표를 분석 자료로만 남긴다', result: '굴절 좌표를 분석해 정보를 확보했습니다.', effects: [{ resource: 'information', amount: 25 }] }
    ]
});

goodRandomEventDefinitions.push({
    title: '민간 수송대의 호위 요청',
    eventGroup: 'special-operation',
    body: ['민간 수송대가 불안정 항로를 통과하기 위해 관리국의 호위를 요청했습니다. 수락하면 기간 한정 의뢰가 작전 기록에 등록됩니다.'],
    choices: [
        { label: '호위 의뢰를 접수한다', result: '기간 한정 의뢰가 작전 기록에 등록됐습니다.', effects: [], createActiveOperation: { type: 'commission' } },
        { label: '항로 자료를 넘겨받는다', result: '민간 항로 정보를 확보했습니다.', effects: [{ resource: 'information', amount: 15 }] }
    ]
});

goodRandomEventDefinitions.push({
    title: '폐쇄 정거장의 구조 신호',
    eventGroup: 'special-operation',
    body: ['폐쇄 정거장에서 아직 끊기지 않은 구조 신호가 감지됐습니다. 구조 신호를 따라가면 별도 다이브 작전 기회를 얻을 수 있습니다.'],
    choices: [
        { label: '구조 신호를 작전 기록에 등록한다', result: '기간 한정 다이브 작전이 등록됐습니다.', effects: [], createActiveOperation: { type: 'dive' } },
        { label: '신호의 위치만 기록한다', result: '구조 신호의 위치 정보를 확보했습니다.', effects: [{ resource: 'information', amount: 20 }] }
    ]
});

const goodEventCategoryByTitle = {
    '잔해 속 보급 상자': 'simple', '이터니움 맥동 안정화': 'simple', '샤레이드의 암시장 제보': 'simple',
    '프론트 베이의 감사 인사': 'simple', '폐쇄된 연구실의 자료': 'simple', '챔버의 긴급 수송 계약': 'simple',
    '폐기 함선의 동력 코어': 'simple', '복구된 민간 통신망': 'simple',
    '구조 신호로 맺어진 인연': 'recruitment', '구호 물자 공동 배분': 'recruitment', '무사 귀환한 탐사조': 'recruitment',
    '캄파멘토 기술자의 합류 제안': 'recruitment',
    '세계선 잔향 분석': 'collapse-management', '안전 구역의 확장': 'collapse-management',
    '인과율 관측의 작은 성과': 'collapse-management', '연쇄 붕괴의 조기 차단': 'collapse-management',
    '유물 발견!': 'investment', '붕괴 구역 구조 작전': 'investment', '중계 코어 재가동 투자': 'investment',
    '유미나의 현장 보고': 'continuation', '폐기된 관측소의 재기동': 'continuation',
    '샤레이드 선착장의 기록': 'continuation', '프론트 베이의 응답 지연': 'continuation',
    '기록 보관소의 봉인 문서': 'conditional', '현장 인력의 모범 사례': 'conditional',
    '블랙박스의 서명 패턴': 'conditional', '안정화 프로토콜의 빈칸': 'conditional',
    '로터스의 정제 설비': 'persistent', '함선 정비의 뜻밖의 절약': 'persistent', '관리국 예비 동력 배분': 'persistent',
    '새로운 다이브 좌표': 'special-operation', '발견된 다이브 좌표의 구조 요청': 'special-operation',
    '관측망 밖의 다이브 좌표': 'special-operation', '민간 수송대의 호위 요청': 'special-operation',
    '폐쇄 정거장의 구조 신호': 'special-operation'
};
const goodEventCategoryTargets = {
    simple: 8, recruitment: 4, 'collapse-management': 4, investment: 3,
    continuation: 4, conditional: 4, persistent: 3, 'special-operation': 5
};
goodRandomEventDefinitions.forEach(event => {
    event.eventGroup = goodEventCategoryByTitle[event.title] || event.eventGroup;
});
const goodEventCategoryCounts = goodRandomEventDefinitions.reduce((counts, event) => {
    if (event.eventGroup) counts[event.eventGroup] = (counts[event.eventGroup] || 0) + 1;
    return counts;
}, {});
if (goodRandomEventDefinitions.length !== 35
    || Object.entries(goodEventCategoryTargets).some(([category, count]) => goodEventCategoryCounts[category] !== count)) {
    console.warn('굿 이벤트 유형별 개수 확인 필요', { total: goodRandomEventDefinitions.length, counts: goodEventCategoryCounts });
}

neutralRandomEventDefinitions.push({
    title: '관리국 긴급 의뢰 도착',
    body: ['민간 수송대가 위험 항로의 호위를 요청했습니다. 의뢰는 잠시 동안만 유효하며, 수락하면 작전 기록에 출격 기회가 등록됩니다.'],
    choices: [
        {
            label: '의뢰를 접수한다',
            result: '기간 한정 의뢰가 작전 기록에 등록됐습니다.',
            effects: [],
            createActiveOperation: { type: 'commission' }
        },
        {
            label: '정중히 거절하고 정보를 공유한다',
            result: '의뢰는 거절했지만 항로 정보를 얻었습니다.',
            effects: [{ resource: 'information', amount: 15 }]
        }
    ]
});

function createActiveOperationOpportunity({ type }) {
    const difficulty = operationDifficultyLevels[Math.floor(Math.random() * operationDifficultyLevels.length)];
    const isDive = type === 'dive';
    const id = `event-operation-${game.episode}-${game.turn}-${game.operationRecords.length + 1}`;
    const operation = {
        id,
        eventOperation: true,
        activeOperation: true,
        unread: true,
        operationType: type,
        difficultyLevel: difficulty.level,
        difficultyRank: difficulty.rank,
        requiredPower: difficulty.requiredPower,
        multiplier: difficulty.multiplier,
        name: `발생중인 출격 작전 · ${isDive ? `다이브 · 심도 ${difficulty.level}` : `의뢰 · ${difficulty.rank}급`}`,
        result: '출격 가능',
        description: `권장 전투력 ${difficulty.requiredPower} · 출격 후 소멸 · 자원 배율 ${difficulty.multiplier.toFixed(1)}배`,
        episode: game.episode,
        turn: game.turn,
        expiresTurn: game.turn + 3
    };

    game.operationRecords.unshift(operation);
    updateOperationsNotification();
    return operation;
}

function expireActiveOperations() {
    const previousCount = game.operationRecords.length;
    game.operationRecords = game.operationRecords.filter(operation => {
        if (!operation.activeOperation || !operation.eventOperation) return true;

        const expiresTurn = Number.isFinite(Number(operation.expiresTurn))
            ? Number(operation.expiresTurn)
            : Number(operation.turn || game.turn) + 3;
        operation.expiresTurn = expiresTurn;
        return game.turn < expiresTurn;
    });

    const expiredAny = game.operationRecords.length !== previousCount;
    if (expiredAny && !game.operationRecords.some(operation =>
        operation.id === game.selectedActiveOperationId && operation.activeOperation
    )) {
        game.selectedActiveOperationId = null;
    }
    if (expiredAny) updateOperationsNotification();
}

function updateOperationsNotification() {
    const dot = document.getElementById('operations-unread-dot');
    if (!dot) return;
    dot.hidden = !game.operationRecords.some(operation =>
        (operation.eventOperation || (operation.fixedEvent && operation.unresolved)) && operation.unread
    );
}

const personnelTypeLabels = { counter: '카운터', soldier: '솔저', mechanic: '메카닉' };
const characterTraitLabels = {
    combat: '전투', insight: '통찰', command: '지휘', negotiation: '교섭',
    handiness: '손재주', management: '경영', intelligence: '첩보', exploration: '탐색'
};

const randomEventPoolLimits = { good: 10, neutral: 10, bad: 10 };
const randomEventRewardMultiplier = 2.5;
const randomEventResourceLabels = {
    funds: '자금', eternium: '이터니움', information: '정보',
    reputation: '평판', collapse: '붕괴율', causality: '인과율'
};

// 현재 회차에서 사용할 간결한 이벤트 목록입니다. 명시된 수치는 밸런스 배율을 적용하지 않습니다.
goodRandomEventDefinitions.splice(0, goodRandomEventDefinitions.length,
    {
        title: '아티팩트 발견', preserveAmounts: true,
        body: ['다이브 회수반이 붕괴 구역의 잔해 아래에서 보존 상태가 양호한 아티팩트를 발견했습니다. 유물의 일부를 매각하거나 동력 자원으로 전환할 수 있습니다.'],
        choices: [
            { label: '아티팩트를 매각한다', result: '회수한 아티팩트를 자금으로 전환했습니다.', effects: [{ resource: 'funds', amount: 40 }] },
            { label: '아티팩트를 에너지 코어로 전환한다', result: '아티팩트를 분해해 이터니움을 확보했습니다.', effects: [{ resource: 'eternium', amount: 40 }] }
        ]
    },
    {
        title: '광맥 발견', preserveAmounts: true,
        body: ['현장 정찰대가 균열 가장자리에서 안정된 이터니움 광맥을 확인했습니다. 채굴량을 우선할지, 물자 교환까지 병행할지 결정해야 합니다.'],
        choices: [
            { label: '광맥을 집중 채굴한다', result: '채굴한 이터니움을 확보했습니다.', effects: [{ resource: 'eternium', amount: 40 }] },
            { label: '일부를 교환해 보급품도 확보한다', result: '자금과 이터니움을 확보했습니다.', effects: [{ resource: 'funds', amount: 20 }, { resource: 'eternium', amount: 20 }] }
        ]
    },
    {
        title: '마을 방호 성공', preserveAmounts: true,
        body: ['관리국 전대가 침식체의 접근을 막아 민간 거주 구역을 지켜냈습니다. 마을 대표단이 감사의 뜻을 전하며 보상 방식을 제안했습니다.'],
        choices: [
            { label: '감사와 신뢰를 받아들인다', result: '관리국에 대한 평판이 올랐습니다.', effects: [{ resource: 'reputation', amount: 40 }] },
            { label: '추가 보급을 지원받는다', result: '자금과 평판을 얻었습니다.', effects: [{ resource: 'funds', amount: 20 }, { resource: 'reputation', amount: 20 }] }
        ]
    },
    {
        title: '구조 성공', preserveAmounts: true,
        body: ['구조 신호의 발신자를 침식 구역에서 무사히 구출했습니다. 발신자는 관리국에 합류할 의사를 밝혔지만, 신원 확인을 위해 분석 자원이 필요합니다.'],
        choices: [
            { label: '정보 10을 사용해 신원을 확인하고 영입한다', result: '신원 확인을 마치고 구조된 인물을 영입했습니다.', effects: [{ resource: 'information', amount: -10 }], recruitRandomCharacter: true },
            { label: '구조 활동을 공개해 신뢰를 얻는다', result: '구조 활동이 알려져 평판이 올랐습니다.', effects: [{ resource: 'reputation', amount: 30 }] }
        ]
    },
    {
        title: '세계선 안정화', preserveAmounts: true,
        body: ['관측실이 인접 세계선의 붕괴 파동을 포착했습니다. 안정화 장치를 어느 수준까지 가동할지 선택할 수 있습니다.'],
        choices: [
            { label: '안정화 장치를 가동한다', result: '세계선 붕괴율이 2% 감소했습니다.', effects: [{ resource: 'collapse', amount: -2 }] },
            { label: '예비 코어까지 투입해 안정화한다', result: '세계선 붕괴율이 3% 감소했습니다.', effects: [{ resource: 'collapse', amount: -3 }] },
            { label: '안정화 구역의 잔여 자원을 회수한다', result: '이터니움과 평판을 얻었습니다.', effects: [{ resource: 'eternium', amount: 20 }, { resource: 'reputation', amount: 20 }] }
        ]
    },
    {
        title: '다이브 검출', preserveAmounts: true,
        body: ['장거리 관측망이 미확인 다이브 지점을 포착했습니다. 불안정성이 커지기 전에 작전 기회를 등록하거나, 발견 사실을 민간 협력망에 공개할 수 있습니다.'],
        choices: [
            { label: '특수 다이브 의뢰를 작전 기록에 등록한다', result: '새로운 다이브 작전 기회가 등록됐습니다.', effects: [], createActiveOperation: { type: 'dive' } },
            { label: '발견 정보를 협력망에 공개한다', result: '신속한 정보 공유로 평판이 올랐습니다.', effects: [{ resource: 'reputation', amount: 40 }] }
        ]
    },
    {
        title: '민간 기업 후원', preserveAmounts: true,
        body: ['관리국의 최근 작전 성과를 확인한 민간 기업이 후원 의사를 밝혔습니다. 현금 지원과 대외 신뢰 중 하나를 우선할 수 있습니다.'],
        choices: [
            { label: '후원금을 운영 자금으로 받는다', result: '민간 기업의 후원금이 입금됐습니다.', effects: [{ resource: 'funds', amount: 40 }] },
            { label: '후원 사실을 공식 발표한다', result: '기업의 지지로 관리국 평판이 올랐습니다.', effects: [{ resource: 'reputation', amount: 40 }] }
        ]
    },
    {
        title: '봉쇄선의 돌파구',
        body: ['침식체 무리가 임시 봉쇄선을 밀어붙이고 있습니다. 보유 인원의 특성에 맞춰 전투 또는 현장 복구를 맡길 수 있습니다.'],
        buildChoices() {
            return [
                ...buildTraitSelectionChoices([
                    { trait: 'combat', label: '전투 인원을 투입해 침식체를 밀어낸다', result: '{name}이(가) 침식체 선봉을 격파해 회수 통로를 확보했습니다.', effects: [{ resource: 'eternium', amount: 45 }, { resource: 'reputation', amount: 15 }] },
                    { trait: 'handiness', label: '손재주 인원에게 봉쇄 장비를 복구시킨다', result: '{name}이(가) 봉쇄 장비를 복구해 현장을 정비했습니다.', effects: [{ resource: 'funds', amount: 45 }, { resource: 'eternium', amount: 20 }] }
                ]),
                { label: '전대를 철수시키고 방어선을 재정비한다', result: '통로 확보를 포기하고 방어선을 재정비했습니다.', effects: [{ resource: 'funds', amount: -10 }] }
            ];
        }
    },
    {
        title: '관측망에 남은 잔향',
        body: ['관측망에 동일한 구조 신호가 여러 세계선에서 반복해서 나타납니다. 통찰, 탐색, 첩보 특성을 활용해 서로 다른 방식으로 흔적을 추적할 수 있습니다.'],
        buildChoices() {
            return [
                ...buildTraitSelectionChoices([
                    { trait: 'insight', label: '통찰로 신호의 위장 패턴을 분석한다', result: '{name}이(가) 신호의 위장 패턴을 밝혀 불안정 분기를 특정했습니다.', effects: [{ resource: 'collapse', amount: -3 }, { resource: 'funds', amount: 20 }] },
                    { trait: 'exploration', label: '탐색 인원을 보내 신호 발생 지점을 찾는다', result: '{name}이(가) 신호 발생 지점을 찾아 잔류 물자와 기록을 회수했습니다.', effects: [{ resource: 'information', amount: 30 }, { resource: 'eternium', amount: 35 }] },
                    { trait: 'intelligence', label: '첩보 인원으로 신호 발신자를 역추적한다', result: '{name}이(가) 발신 경로를 추적해 유효한 정보를 확보했습니다.', effects: [{ resource: 'information', amount: 35 }, { resource: 'reputation', amount: 15 }] }
                ]),
                { label: '신호를 격리하고 분석을 보류한다', result: '관측망을 격리하고 추가 분석을 보류했습니다.', effects: [] }
            ];
        }
    }
);

neutralRandomEventDefinitions.splice(0, neutralRandomEventDefinitions.length,
    {
        title: '기업의 거래 제안', preserveAmounts: true,
        body: ['민간 물류 기업이 안전 항로를 통해 이터니움을 공급하는 대신, 관리국의 자금 지원을 요청했습니다. 제안을 수락하거나 거절할 수 있습니다.'],
        choices: [
            { label: '이터니움 30을 제공하고 거래한다', result: '기업과의 거래를 체결했습니다.', effects: [{ resource: 'eternium', amount: -30 }, { resource: 'funds', amount: 60 }] },
            { label: '거래 제안을 거절한다', result: '추가 자원 변동 없이 거래를 거절했습니다.', effects: [] }
        ]
    },
    {
        title: '피난민 지원 요청', preserveAmounts: true,
        body: ['침식 구역을 빠져나온 피난민들이 임시 거점에 모여 있습니다. 지원을 제공하면 관리국에 대한 신뢰를 얻을 수 있지만, 운영 자금이 필요합니다.'],
        choices: [
            { label: '자금 30을 들여 피난민을 지원한다', result: '피난민을 지원해 평판을 얻었습니다.', effects: [{ resource: 'funds', amount: -30 }, { resource: 'reputation', amount: 60 }] },
            { label: '지원 요청을 거절한다', result: '추가 자원 변동 없이 요청을 거절했습니다.', effects: [] }
        ]
    },
    {
        title: '불안정한 세계선', preserveAmounts: true,
        body: ['관측된 분기 하나가 빠르게 흔들리고 있습니다. 이터니움을 투입해 파동을 눌러야 붕괴 확산을 막을 수 있습니다.'],
        choices: [
            { label: '이터니움 40을 투입해 분기를 안정화한다', result: '불안정한 세계선의 붕괴율이 3% 감소했습니다.', effects: [{ resource: 'eternium', amount: -40 }, { resource: 'collapse', amount: -3 }] },
            { label: '분기를 격리하고 안정화를 포기한다', result: '안정화는 포기했지만 붕괴 확산을 감수해야 합니다.', effects: [{ resource: 'collapse', amount: 1 }] }
        ]
    },
    {
        title: '폐기 함선 복구', preserveAmounts: true,
        body: ['표류하던 폐기 함선에서 재가동 가능한 보급 회로가 발견됐습니다. 정비 비용을 먼저 투입하면 이틀 뒤 회수 물자를 받을 수 있습니다.'],
        choices: [
            { label: '자금 20과 이터니움 20을 투입한다', result: '복구 작업을 시작했습니다. 이틀 뒤 회수 자금이 지급됩니다.', effects: [{ resource: 'funds', amount: -20 }, { resource: 'eternium', amount: -20 }], previewText: '자금 -20 · 이터니움 -20 · 2턴 후 자금 +80', turnEffect: { name: '폐기 함선 보급 회로', durationTurns: 1, delayTurns: 2, effects: [{ resource: 'funds', amount: 80 }] } },
            { label: '함선을 포기하고 현 상태를 유지한다', result: '복구하지 않고 함선을 지나쳤습니다.', effects: [] }
        ]
    },
    {
        title: '수상한 인재', preserveAmounts: true,
        body: ['신원 기록이 불완전한 인재가 관리국 합류를 제안했습니다. 검증 자원을 투입하면 합류를 시도할 수 있지만, 실제 신원은 판정 전까지 확인되지 않습니다.'],
        choices: [
            { label: '자금 30과 정보 20을 들여 영입을 시도한다', result: '신원 검증과 영입 판정이 끝났습니다.', previewText: '자금 -30 · 정보 -20 · 성공 확률 50% · 성공 시 무작위 인물 영입', effects: [{ resource: 'funds', amount: -30 }, { resource: 'information', amount: -20 }], probabilityCheck: { baseChance: 50, collapsePenaltyPerPoint: 0, successMessage: '검증에 성공해 인재가 관리국에 합류했습니다.', failureMessage: '신원이 확인되지 않아 영입에 실패했습니다.', costs: [], successEffects: [], failureEffects: [], successRecruitRandomCharacter: true } },
            { label: '검증을 중단하고 제안을 거절한다', result: '추가 자원 변동 없이 제안을 거절했습니다.', effects: [] }
        ]
    },
    {
        title: '혼란에 빠진 대피선단',
        body: ['서로 다른 관제 지시가 대피선단에 전달되어 함선들이 좁은 항로에 몰렸습니다. 지휘·경영·탐색 특성에 따라 선단을 정리하고 보급 손실을 줄일 수 있습니다.'],
        buildChoices() {
            return [
                ...buildTraitSelectionChoices([
                    { trait: 'command', label: '지휘 인원에게 선단 정리를 맡긴다', result: '{name}이(가) 대피선단을 안전 항로로 유도해 신뢰를 얻었습니다.', effects: [{ resource: 'reputation', amount: 35 }, { resource: 'funds', amount: 15 }] },
                    { trait: 'management', label: '경영 인원에게 보급과 수송 순서를 조정시킨다', result: '{name}이(가) 적재와 수송 순서를 조정해 운영 자금을 확보했습니다.', effects: [{ resource: 'funds', amount: 60 }] },
                    { trait: 'exploration', label: '탐색 인원으로 안전한 우회 항로를 찾는다', result: '{name}이(가) 안전 항로를 찾아 구조 물자와 현장 정보를 가져왔습니다.', effects: [{ resource: 'eternium', amount: 35 }, { resource: 'information', amount: 20 }] }
                ]),
                { label: '이터니움 15를 투입해 관리국 보급선을 우회시킨다', result: '이터니움을 소모해 대피 항로를 비웠습니다.', effects: [{ resource: 'eternium', amount: -15 }] },
            ];
        }
    },
    {
        title: '중립 수송대의 통행 협상',
        body: ['중립 수송대가 관리국 구역을 통과하려 합니다. 교섭·경영·첩보 특성으로 각각 계약, 운영, 정보 확보를 시도할 수 있습니다.'],
        buildChoices() {
            return [
                ...buildTraitSelectionChoices([
                    { trait: 'negotiation', label: '교섭 인원에게 통행 계약을 맡긴다', result: '{name}이(가) 수송대와 계약을 성사시켰습니다.', effects: [{ resource: 'funds', amount: 60 }, { resource: 'reputation', amount: 20 }] },
                    { trait: 'management', label: '경영 인원에게 물자 교환을 제안한다', result: '{name}이(가) 물자 배분을 조정해 거래 수익을 확보했습니다.', effects: [{ resource: 'funds', amount: 60 }] },
                    { trait: 'intelligence', label: '첩보 인원으로 수송대의 요구를 파악한다', result: '{name}이(가) 수송대의 실제 수요를 파악해 정보를 얻었습니다.', effects: [{ resource: 'information', amount: 30 }, { resource: 'reputation', amount: 15 }] }
                ]),
                { label: '조건이 맞지 않아 협상을 종료한다', result: '수송대와의 협상을 종료했습니다.', effects: [] }
            ];
        }
    }
);

badRandomEventDefinitions.splice(0, badRandomEventDefinitions.length,
    {
        title: '흔들리는 기업', preserveAmounts: true,
        body: ['연쇄된 세계선 불안정으로 협력 기업의 거래망이 흔들리고 있습니다. 긴급 자금을 투입해 손실을 막거나, 경제 충격이 붕괴 파동으로 번지는 것을 감수해야 합니다.'],
        choices: [
            { label: '자금 30으로 거래망을 지원한다', result: '거래망을 유지했지만 자금을 잃었습니다.', effects: [{ resource: 'funds', amount: -30 }] },
            { label: '개입하지 않고 붕괴 위험을 감수한다', result: '기업망의 혼란이 세계선 붕괴율을 높였습니다.', effects: [{ resource: 'collapse', amount: 2 }] }
        ]
    },
    {
        title: '고위 침식체 출현', preserveAmounts: true,
        body: ['다이브 경계에서 고위 침식체의 반응이 확인됐습니다. 대응 전대에 동력을 지원하거나, 접근을 허용한 대가를 감수해야 합니다.'],
        choices: [
            { label: '이터니움 50을 투입해 대응 전대를 지원한다', result: '침식체를 저지했지만 이터니움을 소모했습니다.', effects: [{ resource: 'eternium', amount: -50 }] },
            { label: '전대를 철수시키고 위험을 감수한다', result: '침식체의 영향으로 붕괴율이 상승했습니다.', effects: [{ resource: 'collapse', amount: 4 }] }
        ]
    },
    {
        title: '함선 동력로 이상', preserveAmounts: true,
        body: ['함선 동력로에서 불규칙한 출력 저하가 발생했습니다. 예비 이터니움을 투입해 출력을 안정시키거나, 불안정한 파동을 감수해야 합니다.'],
        choices: [
            { label: '이터니움 30으로 동력로를 안정화한다', result: '동력로 출력을 안정시켰지만 이터니움을 소모했습니다.', effects: [{ resource: 'eternium', amount: -30 }] },
            { label: '출력 저하를 감수한다', result: '동력로의 이상 파동이 붕괴율을 높였습니다.', effects: [{ resource: 'collapse', amount: 2 }] }
        ]
    },
    {
        title: '정보 오염', preserveAmounts: true,
        body: ['관측망 일부에 정체불명의 오염 신호가 침투했습니다. 오염된 정보를 폐기하거나, 신호가 세계선에 미치는 영향을 감수해야 합니다.'],
        choices: [
            { label: '오염된 정보 50을 폐기한다', result: '오염된 정보를 폐기했지만 정보 자원이 감소했습니다.', effects: [{ resource: 'information', amount: -50 }] },
            { label: '관측망을 그대로 유지한다', result: '오염 신호가 분기를 흔들어 붕괴율이 상승했습니다.', effects: [{ resource: 'collapse', amount: 5 }] }
        ]
    },
    {
        title: '폭동 발생', preserveAmounts: true,
        body: ['보급 지연과 반복된 경보로 거주 구역에서 폭동이 발생했습니다. 현장 질서를 회복하지 못하면 민심과 세계선 안정성 모두 악화될 수 있습니다.'],
        choices: [
            { label: '평판 40에 해당하는 신뢰를 잃고 강제 진압한다', result: '폭동은 진정됐지만 관리국 평판이 하락했습니다.', effects: [{ resource: 'reputation', amount: -40 }] },
            { label: '대응을 미루고 혼란을 감수한다', result: '거주 구역의 혼란이 붕괴율을 높였습니다.', effects: [{ resource: 'collapse', amount: 3 }] }
        ]
    }
);

function containsPositiveInformation(value) {
    if (Array.isArray(value)) return value.some(containsPositiveInformation);
    if (!value || typeof value !== 'object') return false;
    if (value.resource === 'information' && Number(value.amount) > 0) return true;
    return Object.entries(value)
        .some(([key, child]) => key !== 'followUpEvent' && containsPositiveInformation(child));
}

function scaleRandomEventEffectValue(value) {
    if (!value || typeof value !== 'object') return value;
    if (Array.isArray(value)) return value.map(scaleRandomEventEffectValue);

    const copy = Object.fromEntries(Object.entries(value).map(([key, item]) => [key, scaleRandomEventEffectValue(item)]));
    if (typeof copy.resource !== 'string' || !Number.isFinite(Number(copy.amount))) return copy;

    const amount = Number(copy.amount);
    if (amount > 0 && copy.resource !== 'collapse' && copy.resource !== 'information') {
        copy.amount = Math.round(amount * randomEventRewardMultiplier);
    } else if (amount < 0 && copy.resource === 'collapse') {
        copy.amount = Math.round(amount * randomEventRewardMultiplier);
    } else if (amount < 0) {
        const loss = Math.abs(amount);
        const adjustedLoss = loss === 15
            ? 20
            : loss === 20
                ? 30
                : Math.ceil((loss * 1.25) / 5) * 5;
        copy.amount = -adjustedLoss;
    }
    return copy;
}

function getRandomEventChoices(event) {
    const sourceChoices = typeof event.buildChoices === 'function'
        ? event.buildChoices()
        : event.choices || [];
    return sourceChoices
        .filter(choice => !containsPositiveInformation(choice) || Boolean(choice.traitCharacterSelection))
        .map(choice => {
            const preserveAmounts = event.preserveAmounts || choice.preserveAmounts;
            const choiceForScaling = { ...choice };
            delete choiceForScaling.followUpEvent;
            const normalized = preserveAmounts
                ? choiceForScaling
                : scaleRandomEventEffectValue(choiceForScaling);
            if (choice.followUpEvent) normalized.followUpEvent = choice.followUpEvent;
            const originalCosts = [];
            const collectCosts = value => {
                if (Array.isArray(value)) return value.forEach(collectCosts);
                if (!value || typeof value !== 'object') return;
                if (typeof value.resource === 'string' && Number(value.amount) < 0 && value.resource !== 'collapse') {
                    originalCosts.push(value);
                }
                Object.entries(value).forEach(([key, child]) => {
                    if (key !== 'followUpEvent') collectCosts(child);
                });
            };
            collectCosts(choice);
            for (const field of ['label', 'result']) {
                if (typeof normalized[field] !== 'string') continue;
                originalCosts.forEach(cost => {
                    const label = randomEventResourceLabels[cost.resource] || cost.resource;
                    const oldText = `${label} ${Math.abs(cost.amount)}`;
                    const adjustedCost = preserveAmounts ? cost.amount : scaleRandomEventEffectValue(cost).amount;
                    const newText = `${label} ${Math.abs(adjustedCost)}`;
                    normalized[field] = normalized[field].replaceAll(oldText, newText);
                });
            }

            const summarize = effects => (effects || []).map(effect => {
                const label = randomEventResourceLabels[effect.resource] || effect.resource;
                const unit = ['collapse', 'causality'].includes(effect.resource) ? '%' : '';
                return `${label} ${effect.amount > 0 ? '+' : ''}${effect.amount}${unit}`;
            }).join(' · ');
            const check = normalized.probabilityCheck;
            if (normalized.traitCharacterSelection) {
                normalized.previewText = `${characterTraitLabels[normalized.traitCharacterSelection.trait]} 특성 인원 선택 · ${summarize(normalized.traitCharacterSelection.effects) || '자원 변동 없음'}`;
            } else if (check) {
                const costs = summarize([
                    ...(normalized.effects || []).filter(effect => effect.amount < 0),
                    ...(check.costs || [])
                ]);
                const successOutcome = check.successRecruitRandomCharacter
                    ? '무작위 인물 1명 영입'
                    : summarize(check.successEffects) || '자원 변동 없음';
                normalized.previewText = normalized.previewText
                    || `${costs ? `${costs} · ` : ''}성공 확률 ${check.baseChance}% · 성공 시 ${successOutcome} · 실패 시 ${summarize(check.failureEffects) || '영입 실패'}`;
            } else if (normalized.turnEffect?.delayTurns) {
                normalized.previewText ||= `${normalized.turnEffect.delayTurns}턴 후 ${summarize(normalized.turnEffect.effects)}`;
            } else if (normalized.turnEffect) {
                normalized.previewText = `${normalized.turnEffect.durationTurns}턴간 ${summarize(normalized.turnEffect.effects)} / 턴`;
            } else {
                const previewParts = [];
                const effects = summarize(normalized.effects);
                if (effects) previewParts.push(effects);
                if (normalized.recruitRandomCharacter) previewParts.push('무작위 인물 1명 영입');
                if (normalized.createActiveOperation) previewParts.push(`기간 한정 ${normalized.createActiveOperation.type === 'dive' ? '다이브' : '의뢰'} 작전 등록`);
                if (normalized.discoverDiveSite) previewParts.push('새로운 다이브 장소 발견');
                if (normalized.followUpEvent) previewParts.push('후속 이벤트 발생');
                normalized.previewText = previewParts.join(' · ') || '자원 변동 없음';
            }
            return normalized;
        });
}

function prepareRandomEventDefinition(event) {
    const prepared = { ...event };
    prepared.choices = getRandomEventChoices({ choices: event.choices || [], preserveAmounts: event.preserveAmounts });
    if (typeof event.buildChoices === 'function') {
        prepared.buildChoices = () => getRandomEventChoices({
            buildChoices: event.buildChoices.bind(event),
            preserveAmounts: event.preserveAmounts
        });
    } else {
        delete prepared.buildChoices;
    }
    return prepared;
}

function createCompactRandomEventPool(events, limit) {
    const prepared = events
        .map(prepareRandomEventDefinition)
        .filter(event => (event.buildChoices ? event.buildChoices() : event.choices).length > 0);
    const count = Math.min(limit, prepared.length);
    if (count === prepared.length) return prepared;
    return Array.from({ length: count }, (_, index) => prepared[Math.floor(index * prepared.length / count)]);
}

// 풀을 줄여 고유 이벤트 수를 제한하고, 정보 보상 선택지는 풀에서 제외합니다.
const randomEventPools = {
    1: {
        good: createCompactRandomEventPool(goodRandomEventDefinitions, randomEventPoolLimits.good),
        neutral: createCompactRandomEventPool(neutralRandomEventDefinitions, randomEventPoolLimits.neutral),
        bad: createCompactRandomEventPool(badRandomEventDefinitions, randomEventPoolLimits.bad)
    }
};

function getTurnEventProbabilities(completedTurn = game.turn) {
    // 에피소드별 기본 확률을 먼저 계산하고 인물 효과를 마지막에 적용합니다.
    const base = { good: 65, neutral: 30, bad: 5 };
    if (game.episode === 1) {
        const turnIncrease = Math.floor(completedTurn / 5) * 5;
        const collapseIncrease = game.resources.collapse >= 15 ? 10 : 0;
        const increase = Math.min(base.good, turnIncrease + collapseIncrease);
        base.good -= increase;
        base.bad += increase;
    }
    const passiveBadBonus = game.characters.reduce((total, character) => {
        const passive = characterCatalog.find(entry => entry.id === character.id)?.passives;
        return total + (passive?.badEventChanceBonus || 0);
    }, 0);
    const bonus = Math.min(base.good, Math.max(0, passiveBadBonus));
    return { good: base.good - bonus, neutral: base.neutral, bad: base.bad + bonus };
}

function getRandomEventOccurrenceChance(completedTurn = game.turn) {
    if (game.episode === 2) {
        if (!game.overflow) return 50;
        const overflowTurnCount = Math.max(1, game.episodeTwoTurns - EPISODE_TWO_OVERFLOW_TURNS + 1);
        return Math.min(100, 50 + overflowTurnCount * 5);
    }
    const overflowTurn = getOverflowTurn();
    const overflowStarted = game.episode === 1 && (game.overflow || completedTurn >= overflowTurn);
    if (!overflowStarted) return 50;
    const overflowTurnCount = Math.max(1, completedTurn - overflowTurn + 1);
    return Math.min(100, 50 + overflowTurnCount * 5);
}

function getOverflowTurn() {
    return 40 + (game.characters.some(character => character.id === 133) ? 5 : 0);
}

function drawTurnEvent(completedTurn) {
    const eventPool = randomEventPools[game.episode] || randomEventPools[1];
    if (!eventPool) return null;

    if (Math.random() * 100 >= getRandomEventOccurrenceChance(completedTurn)) return null;

    const probabilities = getTurnEventProbabilities(completedTurn);
    const roll = Math.random() * 100;
    const category = roll < probabilities.good
        ? 'good'
        : roll < probabilities.good + probabilities.neutral
            ? 'neutral'
            : 'bad';
    const events = (eventPool[category] || []).filter(event =>
        (!event.condition || event.condition())
        && (event.buildChoices ? event.buildChoices() : event.choices || []).length > 0
    );
    if (!events.length) return null;

    const eventIndex = Math.floor(Math.random() * events.length);
    const event = events[eventIndex];
    const choices = event.buildChoices ? event.buildChoices() : event.choices || [];
    return {
        ...event,
        choices,
        buildChoices: null,
        eventKey: `${game.episode}:${category}:${eventIndex}`,
        episode: game.episode,
        eventCategory: category,
        id: `random-turn-${completedTurn}`,
        type: 'random',
        source: '하이브컨트롤',
        random: true
    };
}


const confirmedEventPriority = {
    random: 0,
    turn: 1,
    causality: 2,
    collapse: 3
};
let confirmedEventBatchDepth = 0;


function batchConfirmedEvents(action) {
    confirmedEventBatchDepth += 1;

    try {
        return action();
    } finally {
        confirmedEventBatchDepth -= 1;

        if (confirmedEventBatchDepth === 0) {
            showNextConfirmedEvent();
        }
    }
}


// ========================================
// 공통 유틸리티
// ========================================

function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, char => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    })[char]);
}


// ========================================
// 자원 변경
// ========================================

function changeResource(resource, amount) {
    if (!Object.prototype.hasOwnProperty.call(game.maxResources, resource)) {
        console.warn(`존재하지 않는 자원입니다: ${resource}`);
        return false;
    }

    if (!Number.isFinite(amount)) {
        console.warn('자원 변경량은 유효한 숫자여야 합니다.');
        return false;
    }

    const maxValue = game.maxResources[resource];

    game.resources[resource] = Math.min(
        maxValue,
        Math.max(0, game.resources[resource] + amount)
    );

    updateUI();
    return true;
}


function changeCausality(amount) {
    if (!Number.isFinite(amount)) {
        console.warn('인과율 변경량은 유효한 숫자여야 합니다.');
        return false;
    }

    game.resources.causality = Math.min(
        100,
        Math.max(0, game.resources.causality + amount)
    );

    updateUI();
    return true;
}


function changeCollapse(amount, { event = false } = {}) {
    if (!Number.isFinite(amount)) {
        console.warn('붕괴율 변경량은 유효한 숫자여야 합니다.');
        return false;
    }

    if (event && amount > 0 && game.characters.some(character => character.id === 133)) {
        amount = Math.ceil(amount * 0.5);
    }
    const previousCollapse = game.resources.collapse;
    game.resources.collapse = Math.min(
        100,
        Math.max(0, game.resources.collapse + amount)
    );

    if (game.episode === 1 && !game.replacerThreat && previousCollapse < 15 && game.resources.collapse >= 15) {
        game.replacerThreat = true;
    }

    updateUI();

    confirmedEventDefinitions
        .filter(event => (event.episode || 1) === game.episode && Number.isFinite(event.collapseAt)
            && previousCollapse < event.collapseAt
            && game.resources.collapse >= event.collapseAt)
        .forEach(queueConfirmedEvent);

    return true;
}

function hasUnresolvedFixedEvent() {
    return game.operationRecords.some(record => record.fixedEvent && record.unresolved);
}

function blockForUnresolvedFixedEvent() {
    if (game.gameOver) {
        showActionToast('게임 종료', [
            { label: '리플레이서 신디케이트 교전에서 패배했습니다.', amount: 0, unit: '' }
        ]);
        return true;
    }
    if (!hasUnresolvedFixedEvent()) return false;
    showActionToast('행동 불가', [
        { label: '고정 이벤트를 먼저 해결해야 합니다.', amount: 0, unit: '' }
    ]);
    return true;
}

function resumeFixedEvent(eventId = game.activeConfirmedEventId, { navigateToDashboard = false } = {}) {
    const event = confirmedEventDefinitions.find(definition =>
        definition.id === eventId && definition.fixed
    );
    const record = game.operationRecords.find(entry =>
        entry.fixedEvent && entry.eventId === eventId && entry.unresolved
    );
    if (!event || !record) return false;

    if (navigateToDashboard) navigateTo('dashboard', { replaceHistory: true });
    game.activeConfirmedEventId = event.id;
    game.confirmedEvents = game.confirmedEvents.filter(id => id !== event.id);
    game.pendingConfirmedEvents = game.pendingConfirmedEvents.filter(id => id !== event.id);
    showConfirmedEvent(event);
    return true;
}


// v7: exact, user-approved scene sources. Each mount is isolated from game CSS.
const awApprovedScenes = Object.freeze({
  "kresnik": {duration:7800, rootId:"kresnik-review", html:"<div id=\"kresnik-review\">\n  <div class=\"kr-stage\" aria-label=\"류드밀라 크레스니크 각성 연출\">\n    <canvas class=\"kr-image\" width=\"1600\" height=\"1000\" aria-hidden=\"true\"></canvas>\n    <canvas class=\"kr-light\" width=\"1600\" height=\"1000\" aria-hidden=\"true\"></canvas>\n    <div class=\"kr-name\" aria-hidden=\"true\">\n      <div class=\"kr-rarity\">U L T I M A T E &nbsp; R A R E</div>\n      <div class=\"kr-ko\">류드밀라</div>\n      <div class=\"kr-rule\"></div>\n      <div class=\"kr-alias\">크레스니크</div>\n      <div class=\"kr-en\">K R E S N I K</div>\n    </div>\n  </div>\n  <div class=\"viz-row kr-controls\">\n    <button class=\"btn btn-primary\" type=\"button\" id=\"kr-play\">연출 재생</button>\n    <button class=\"btn\" type=\"button\" id=\"kr-replay\">다시 재생</button>\n    <label class=\"form-check\"><input class=\"form-check-input\" type=\"checkbox\" id=\"kr-sound\" checked><span class=\"form-check-label\">효과음</span></label>\n    <output class=\"text-small tabular-nums\" id=\"kr-time\">0.0 / 7.8초</output>\n  </div>\n  <input class=\"form-range\" id=\"kr-seek\" type=\"range\" min=\"0\" max=\"7800\" step=\"10\" value=\"0\" aria-label=\"연출 재생 위치\">\n</div>", css:"\n#kresnik-review .kr-stage{position:relative;aspect-ratio:8/5;overflow:hidden;isolation:isolate;container-type:inline-size;background:#05040a}\n#kresnik-review .kr-stage canvas{position:absolute;display:block;inset:0;width:100%;height:100%;pointer-events:none}\n#kresnik-review .kr-light{z-index:2}\n#kresnik-review .kr-name{position:absolute;z-index:3;left:0;right:0;top:50%;text-align:center;color:#fff;transform:translateY(-50%);pointer-events:none;opacity:0;font-family:system-ui,\"Noto Sans KR\",\"Malgun Gothic\",sans-serif;text-shadow:0 2px 10px #000,0 0 26px #c3528766}\n#kresnik-review .kr-rarity{font-size:clamp(8px,1.55cqw,17px);font-weight:500;letter-spacing:.17em;color:#e9bfdc;white-space:nowrap}\n#kresnik-review .kr-ko{font-size:clamp(28px,8.5cqw,88px);font-weight:850;letter-spacing:.13em;line-height:1.18;margin:.9cqw 0 1cqw;padding-left:.13em;color:#fff}\n#kresnik-review .kr-rule{width:64%;height:1px;margin:0 auto 1.5cqw;background:linear-gradient(90deg,transparent,#bd71f3 20%,#fff5fa 50%,#f45188 80%,transparent);box-shadow:0 0 9px #d88bd4}\n#kresnik-review .kr-alias{font-size:clamp(15px,4.4cqw,47px);font-weight:750;line-height:1.25;letter-spacing:.18em;padding-left:.18em}\n#kresnik-review .kr-en{font-size:clamp(8px,1.55cqw,17px);font-weight:500;letter-spacing:.22em;color:#edc6e6;margin-top:1.6cqw}\n#kresnik-review .kr-controls{margin:12px 0 6px;gap:10px}\n#kresnik-review #kr-time{margin-left:auto;white-space:nowrap}\n#kresnik-review #kr-seek{width:100%}\n", mount(shadow){

return (()=>{
'use strict';
const root=shadow.getElementById('kresnik-review');
const src=document.createElement('canvas');src.width=1600;src.height=1000;
const ink=src.getContext('2d'), image=root.querySelector('.kr-image'), overlay=root.querySelector('.kr-light'), light=overlay.getContext('2d');
const name=root.querySelector('.kr-name'), play=root.querySelector('#kr-play'), replay=root.querySelector('#kr-replay'), seek=root.querySelector('#kr-seek'), time=root.querySelector('#kr-time'), mute=root.querySelector('#kr-sound');
const W=800,H=500,S=2,CX=400,CY=250,DURATION=7800,SUCK=2800,GONE=5150,SNAP=5390;
let seed=9093;
const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
const rand=(a,b)=>a+random()*(b-a),clamp=x=>Math.max(0,Math.min(1,x)),smooth=(a,b,x)=>{const u=clamp((x-a)/(b-a));return u*u*(3-2*u);};
const snow=Array.from({length:220},(_,i)=>({x:rand(-170,970),y:rand(-150,650),v:rand(180,430),len:rand(7,65),w:rand(.45,1.7),a:rand(.21,.79),phase:rand(0,6.28),depth:i%5===0?1:0}));
const winds=Array.from({length:12},()=>({x:rand(-100,100),y:rand(-180,670),v:rand(25,70),bend:rand(-70,90),w:rand(1.3,5.5),a:rand(.045,.11)}));
const motes=Array.from({length:35},()=>({a:rand(0,Math.PI*2),r:rand(45,345),v:rand(.3,1),size:rand(.35,1.15),color:random()<.5?'#e1a7ff':'#fe829f'}));
ink.setTransform(S,0,0,S,0,0);
light.setTransform(S,0,0,S,0,0);
function gradient(ctx,x,y,r,stops){const g=ctx.createRadialGradient(x,y,0,x,y,r);for(const [p,c] of stops)g.addColorStop(p,c);return g;}
function stroke(ctx,x1,y1,x2,y2,c,w){ctx.strokeStyle=c;ctx.lineWidth=w;ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke();}
function drawStorm(ms){
 const t=ms/1000;
 ink.globalAlpha=1;
 ink.fillStyle=gradient(ink,400,220,520,[[0,'#344654'],[.42,'#1c2939'],[.72,'#0e1520'],[1,'#06080f']]);ink.fillRect(0,0,W,H);
 const cold=gradient(ink,210,365,330,[[0,'#647e963a'],[1,'#52708700']]);ink.fillStyle=cold;ink.fillRect(0,0,W,H);
 ink.lineCap='round';
 for(const d of winds){const y=((d.y+t*d.v+900)%820)-180;
  ink.globalAlpha=d.a;ink.strokeStyle='#d7eaf8';ink.lineWidth=d.w;ink.beginPath();ink.moveTo(-130,y+100);ink.bezierCurveTo(105,y-25+d.bend,530,y-28,930,y-250+d.bend);ink.stroke();
  ink.globalAlpha=d.a*.65;ink.lineWidth=d.w*.38;ink.beginPath();ink.moveTo(-80,y+108);ink.bezierCurveTo(155,y-20,530,y-35,900,y-230);ink.stroke();
 }
 for(const f of snow){const x=((f.x+t*f.v+1140)%1140)-170,y=((f.y-t*f.v*.31+800)%800)-150+Math.sin(t*2.4+f.phase)*9;
  ink.globalAlpha=f.a;stroke(ink,x,y,x-f.len*(f.depth?1.23:1),y+f.len*.29,f.depth?'#f8fcff':'#b6cad9',f.w*(f.depth?1.6:1));
  if(f.depth&&f.len>28){ink.globalAlpha=f.a*.16;stroke(ink,x,y,x-f.len*1.5,y+f.len*.42,'#edfaff',f.w*3.2);}
 }
 ink.globalAlpha=1;
 const vign=gradient(ink,CX,CY,500,[[0,'#070a1100'],[.55,'#070a1100'],[1,'#03040acb']]);ink.fillStyle=vign;ink.fillRect(0,0,W,H);
 ink.globalAlpha=smooth(40,510,ms);ink.textBaseline='middle';ink.textAlign='center';ink.font='700 37px system-ui,"Malgun Gothic","Noto Sans KR",sans-serif';
 ink.shadowColor='#b94d69';ink.shadowBlur=25;ink.fillStyle='#ffeced';ink.fillText('적들에게 강철의 눈보라를 선사하도록!',CX,CY,720);
 ink.shadowBlur=0;ink.globalAlpha=1;
}
const vertex=`attribute vec2 v;varying vec2 uv;
void main(){uv=v*.5+.5;gl_Position=vec4(v,0.,1.);}`;
const fragment=`precision highp float;
varying vec2 uv; uniform sampler2D tex;uniform float q,t;
const vec2 size=vec2(800.,500.);
void main(){
 vec2 p=(uv-.5)*size;
 float r=length(p),a=atan(p.y,p.x);
 float f=smoothstep(0.,1.,q),shrink=mix(1.,.012,pow(q,1.40));
 float reach=475.;
 float sr=reach*pow(max(r/(reach*shrink),.00001),1./(1.+.68*f));
 float tw=(q*3.05+f*4.1)*(1.-smoothstep(0.,reach*1.10,sr));
 float ang=a-tw;
 vec2 tc=vec2(cos(ang),sin(ang))*sr/size+.5;
 float edge=min(min(tc.x,1.-tc.x),min(tc.y,1.-tc.y));
 vec3 black=vec3(.010,.006,.017);
 vec3 col=mix(black,texture2D(tex,clamp(tc,0.,1.)).rgb,smoothstep(-.014,.036,edge));
 float onset=smoothstep(0.,.14,q),vanish=1.-smoothstep(.84,1.,q),live=onset*vanish;
 float core=(10.+49.*smoothstep(0.,.48,q))*vanish;
 float rim=exp(-pow((r-core)/max(1.2,core*.045),2.))*live;
 float glow=exp(-pow((r-core)/max(5.,core*.31),2.))*live;
 float spiral=3.*(a-t*2.8)+5.25*log(max(2.,r)/max(1.,core));
 float stream=pow(.5+.5*cos(spiral),8.)*exp(-max(0.,r-core)/max(14.,111.*shrink))*smoothstep(core,core+8.,r)*live;
 float fine=pow(.5+.5*cos(spiral+1.0),23.)*exp(-max(0.,r-core)/max(12.,148.*shrink))*smoothstep(core,core+9.,r)*live;
 vec3 purple=vec3(.48,.13,1.),red=vec3(1.,.085,.25);
 vec3 hue=mix(purple,red,.5+.5*sin(a-t*2.8));
 col+=hue*(.96*rim+.25*glow+.62*stream+.19*fine)+vec3(.78,.40,.8)*rim*.35;
 float disk=(1.-smoothstep(core-.5,core+1.3,r))*onset;
 col=mix(col,vec3(.002,.001,.006),disk);
 col=mix(col,black,smoothstep(.89,1.,q));col*=1.-smoothstep(.975,1.,q);
 gl_FragColor=vec4(col,1.);
}`;
let gl=null,program=null,texture=null,vertBuffer=null,uq=null,ut=null,draw2d=null,target=image,uploaded=-1;
let shaderList=[];
function initGL(){
 try{
  gl=image.getContext('webgl',{alpha:false,depth:false,stencil:false,antialias:false,preserveDrawingBuffer:true,powerPreference:'low-power'});
  if(!gl)throw Error('WebGL unavailable');
  const compile=(kind,source)=>{let sh=gl.createShader(kind);shaderList.push(sh);gl.shaderSource(sh,source);gl.compileShader(sh);if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh));return sh;};
  program=gl.createProgram();gl.attachShader(program,compile(gl.VERTEX_SHADER,vertex));gl.attachShader(program,compile(gl.FRAGMENT_SHADER,fragment));gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);vertBuffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,vertBuffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
  const pos=gl.getAttribLocation(program,'v');gl.enableVertexAttribArray(pos);gl.vertexAttribPointer(pos,2,gl.FLOAT,false,0,0);
  texture=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,texture);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,W*S,H*S,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
  gl.uniform1i(gl.getUniformLocation(program,'tex'),0);uq=gl.getUniformLocation(program,'q');ut=gl.getUniformLocation(program,'t');gl.viewport(0,0,W*S,H*S);
 }catch(err){useCPU();}
}
function freeGPU(){if(!gl)return;if(texture)gl.deleteTexture(texture);if(vertBuffer)gl.deleteBuffer(vertBuffer);if(program)gl.deleteProgram(program);for(const sh of shaderList)gl.deleteShader(sh);}
function useCPU(){freeGPU();gl=null;target=image.cloneNode(false);image.replaceWith(target);draw2d=target.getContext('2d');if(draw2d)draw2d.setTransform(S,0,0,S,0,0);}
function cpuWarp(q,t){
 if(!draw2d)return;const c=draw2d;c.globalAlpha=1;c.fillStyle='#050309';c.fillRect(0,0,W,H);
 if(q>=1)return;if(q<=0){c.drawImage(src,0,0,W,H);return;}
 const f=q*q*(3-2*q),shrink=1-.988*Math.pow(q,1.4),reach=475,rings=42;
 const map=r=>reach*shrink*Math.pow(r/reach,1+.68*f);
 for(let i=rings-1;i>=0;i--){let a=reach*i/rings,b=reach*(i+1)/rings,m=(a+b)/2,rad=map(m)/Math.max(1,m),tw=(q*3.05+f*4.1)*(1-smooth(0,reach*1.10,m));
  c.save();c.translate(CX,CY);c.beginPath();c.arc(0,0,map(b)+.85,0,Math.PI*2);if(map(a)>.85)c.arc(0,0,map(a)-.85,0,Math.PI*2,true);c.clip('evenodd');c.rotate(-tw);c.scale(rad,rad);c.drawImage(src,-CX,-CY,W,H);c.restore();
 }
 const env=smooth(0,.14,q)*(1-smooth(.84,1,q)),core=(10+49*smooth(0,.48,q))*(1-smooth(.84,1,q));
 if(core>1){c.save();c.translate(CX,CY);c.rotate(-t*2.8);c.globalAlpha=env;
  for(let k=0;k<3;k++){c.rotate(Math.PI*2/3);let prev=null;for(let i=0;i<=70;i++){let u=i/70,r=core+u*(145*shrink+14),ang=-1.75*Math.log(r/core),x=r*Math.cos(ang),y=r*Math.sin(ang);if(prev){c.globalAlpha=env*(1-u)*.65;stroke(c,prev[0],prev[1],x,y,k%2?'#f75985':'#9851ff',3.1*(1-u)+.7);}prev=[x,y];}}
  c.globalAlpha=env;const g=gradient(c,0,0,core+14,[[0,'#05020a'],[core/(core+14)-.01,'#05020a'],[core/(core+14),'#e895f5'],[1,'#ad45dd00']]);c.fillStyle=g;c.beginPath();c.arc(0,0,core+14,0,Math.PI*2);c.fill();c.restore();
 }
 c.globalAlpha=smooth(.9,1,q);c.fillStyle='#000';c.fillRect(0,0,W,H);c.globalAlpha=1;
}
let sourceAt=-1;
function renderLight(ms){
 light.clearRect(0,0,W,H);light.globalAlpha=1;
 const final=smooth(SNAP+150,SNAP+720,ms),s=(ms-SNAP)/1000;
 if(ms>=GONE&&ms<SNAP){const a=1-smooth(GONE,SNAP,ms);light.fillStyle=gradient(light,CX,CY,15,[[0,'rgba(255,219,244,'+(.85*a)+')'],[1,'#d874fd00']]);light.fillRect(CX-15,CY-15,30,30);stroke(light,CX-5*a,CY,CX+5*a,CY,'#e5b8f7',.9);stroke(light,CX,CY-5*a,CX,CY+5*a,'#f6d9f7',.9);}
 if(s>=0&&s<1.05){
  const rise=smooth(0,.11,s),decay=1-smooth(.18,1.05,s),a=rise*decay;
  light.globalAlpha=a;light.fillStyle=gradient(light,CX,CY,200,[[0,'#fff'],[.10,'#ffc5f3be'],[.35,'#ff42814a'],[.65,'#9144e83b'],[1,'#9144e800']]);light.fillRect(0,0,W,H);
  const len=600*rise,thick=1+23*(1-smooth(.06,.55,s));
  const h=light.createLinearGradient(CX-len,CY,CX+len,CY);h.addColorStop(0,'#f9528d00');h.addColorStop(.32,'#f8508c');h.addColorStop(.5,'#fffbff');h.addColorStop(.68,'#f9528d');h.addColorStop(1,'#f9528d00');
  const v=light.createLinearGradient(CX,CY-len,CX,CY+len);v.addColorStop(0,'#9e61ff00');v.addColorStop(.30,'#a35dff');v.addColorStop(.50,'#fffaff');v.addColorStop(.7,'#bb75ff');v.addColorStop(1,'#a35dff00');
  const beam=(L,T,fill,vertical)=>{light.beginPath();if(!vertical){light.moveTo(CX-L,CY);light.quadraticCurveTo(CX-40,CY-T*.2,CX,CY-T);light.quadraticCurveTo(CX+40,CY-T*.2,CX+L,CY);light.quadraticCurveTo(CX+40,CY+T*.2,CX,CY+T);light.quadraticCurveTo(CX-40,CY+T*.2,CX-L,CY);}
   else{light.moveTo(CX,CY-L);light.quadraticCurveTo(CX+T*.2,CY-40,CX+T,CY);light.quadraticCurveTo(CX+T*.2,CY+40,CX,CY+L);light.quadraticCurveTo(CX-T*.2,CY+40,CX-T,CY);light.quadraticCurveTo(CX-T*.2,CY-40,CX,CY-L);}light.fillStyle=fill;light.fill();};
  beam(len,thick,h,false);beam(len*.74,thick*.78,v,true);
  light.globalAlpha=a*.8;stroke(light,CX-len,CY,CX+len,CY,'#fff3fb',1.2);stroke(light,CX,CY-len*.74,CX,CY+len*.74,'#fff5fd',1);
  light.globalAlpha=a*.55;light.strokeStyle='#e6adff';light.lineWidth=1;light.beginPath();light.arc(CX,CY,10+180*smooth(.07,.8,s),0,Math.PI*2);light.stroke();
  light.globalAlpha=1;
 }
 if(final>0){
  light.globalAlpha=final*.48;light.fillStyle=gradient(light,CX,CY,275,[[0,'#40122945'],[.35,'#37132c45'],[.65,'#27123a34'],[1,'#09071400']]);light.fillRect(0,0,W,H);
  for(const d of motes){let a=d.a+(ms-SNAP)*.00010*d.v,r=d.r+(ms-SNAP)*.011*d.v;let x=CX+Math.cos(a)*r,y=CY+Math.sin(a)*r*.68;light.globalAlpha=final*.25*(1-smooth(260,400,r));light.fillStyle=d.color;light.beginPath();light.arc(x,y,d.size,0,Math.PI*2);light.fill();}
  light.globalAlpha=1;
 }
 name.style.opacity=String(final);
 name.style.transform='translateY(-50%) scale('+(1.075-.075*final)+')';
}
function render(ms){
 const t=Math.max(0,Math.min(DURATION,ms)),sample=Math.min(SUCK,t),q=clamp((t-SUCK)/(GONE-SUCK));
 if(t<GONE){if(sample!==sourceAt){drawStorm(sample);sourceAt=sample;}}
 if(gl&&gl.isContextLost())useCPU();
 if(gl){if(sourceAt<0){drawStorm(SUCK);sourceAt=SUCK;}gl.useProgram(program);gl.bindTexture(gl.TEXTURE_2D,texture);
  if(uploaded!==sourceAt){gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,gl.RGBA,gl.UNSIGNED_BYTE,src);uploaded=sourceAt;}
  gl.uniform1f(uq,q);gl.uniform1f(ut,t/1000);gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
 }else cpuWarp(q,t/1000);
 renderLight(t);
 seek.value=String(t);time.textContent=(t/1000).toFixed(1)+' / 7.8초';
}
const snap=new Audio('data:audio/wav;base64,UklGRgZeAABXQVZFZm10IBAAAAABAAEAwF0AAIC7AAACABAATElTVBoAAABJTkZPSVNGVA0AAABMYXZmNjEuNy4xMDMAAGRhdGHAXQAABwAGAAUABgAGAAYABgAFAAYABwAFAAcABgAGAAYABwAHAAYABwAGAAYABwAHAAcABgAHAAcABwAHAAYABgAHAAcABgAGAAcABwAHAAYACAAGAAcABwAHAAcABwAHAAcABwAGAAcABwAHAAcACAAIAAcABwAHAAcABwAIAAcABgAHAAgABwAIAAgABwAHAAYABwAHAAYABwAGAAcABwAHAAYABwAHAAgABwAHAAcABwAIAAcABwAHAAcABwAGAAcABwAHAAgABwAHAAgACAAGAAcABwAHAAgABgAIAAgABwAHAAcABgAGAAcABwAHAAcABwAHAAgABwAHAAcACAAHAAYABwAHAAcABwAIAAcABgAIAAcABwAHAAcABwAHAAcABwAHAAYABwAGAAcACAAHAAcABwAHAAcACAAHAAcABwAHAAgACAAHAAYABwAHAAcABgAGAAcABwAHAAcABwAGAAYABwAGAAcABwAHAAYABwAGAAYABgAGAAcABgAGAAcABgAGAAYABgAHAAUABgAGAAcABgAHAAcABgAIAAYABwAHAAYABgAGAAcABwAFAAYABgAGAAgABgAGAAYABgAGAAcABwAFAAYABgAHAAcABQAHAAYABgAGAAcABwAHAAcABgAGAAYABwAGAAYABgAGAAcABgAGAAcABQAGAAYABgAHAAUABwAGAAYABwAGAAYABwAHAAYABgAFAAYABgAGAAYABgAGAAYABgAFAAcABgAFAAUABgAGAAYABQAHAAYABQAHAAcABgAFAAcABwAGAAYABgAHAAUABgAFAAYABgAGAAYABQAGAAYABQAGAAYABQAFAAUABgAGAAUABQAFAAYABAAGAAUABAAFAAUABQAFAAYABQAFAAQABgAFAAQABQAFAAYABgAFAAQABQAGAAUABQAFAAQABAAFAAQABAAFAAUABQAFAAUABQAEAAYABQAFAAUABAAFAAUABQAFAAUABAAEAAUABQAFAAUABQAFAAYABQAFAAUABAAFAAUABQAGAAUABQAFAAUABAAFAAYABQAEAAQABgAEAAUABAAFAAUABAAEAAQABQAEAAQABAAEAAQAAwAFAAUABAAFAAQABAAEAAQABAAFAAQABgAEAAQABQAFAAUABAAFAAMABAAFAAUABQAFAAUABQAFAAQABQAFAAQABAAEAAUABQAEAAQABAAEAAUABAAEAAQABQAFAAUABQAFAAUABQAFAAQABQAGAAQABAAEAAQABQAEAAQABAAEAAQABQAFAAQABQAEAAUABQAGAAUABQAFAAUABQAEAAUABQAFAAUABgAFAAQABgAFAAQABQAFAAQABgAGAAUABQAGAAUABAAGAAUABQAFAAQABgAFAAQABQAFAAQABQAFAAUABQAFAAUABQAEAAYABQAEAAUABQAFAAQABAAFAAUABAAFAAQABQAFAAUABQAFAAYABAAEAAUAAwAFAAUABQAFAAQABQAEAAUABAAEAAUABQAFAAQABQAFAAUABAAFAAUABAAEAAUABAAFAAQABQAEAAQABQAEAAUABAAFAAQABQAFAAQABQAFAAUABAAFAAUABQAEAAQABgAGAAQABQAFAAQABAAEAAUABgAEAAUABQAEAAUABgAGAAUABQAEAAUABQAGAAYABAAGAAUABQAFAAUABQAFAAYABAAFAAcABgAGAAUABgAFAAYABgAFAAUABgAFAAYABQAEAAYABQAFAAUABgAGAAUABQAFAAUABQAGAAUABAAFAAYABQAGAAUABQAFAAQABQAFAAQABQAEAAUABQAFAAUABQAGAAYABgAFAAUABQAGAAUABQAGAAYABQAEAAYABQAFAAcABQAGAAYABgAEAAUABQAGAAYABQAHAAcABgAGAAYABgAEAAYABgAGAAYABQAEAAYABQAFAAYABgAFAAUABgAGAAYABgAGAAUABQAHAAYABgAGAAYABgAGAAUABgAGAAUABgAFAAYABwAGAAYABgAGAAYABwAGAAYABgAFAAYABwAGAAUABwAGAAYABQAFAAYABgAGAAYABgAFAAUABwAGAAYABgAGAAUABgAFAAYABgAGAAYABQAFAAcABQAGAAYABQAGAAMABgAFAAYABQAGAAYABQAHAAUABQAHAAYABQAFAAYABgAFAAYABgAFAAcABQAGAAYABgAGAAYABwAFAAUABgAGAAYABQAHAAYABQAGAAYABgAGAAUABQAGAAQABQAFAAUABQAFAAYABQAFAAYABAAFAAUABgAGAAUABgAFAAUABgAGAAUABgAGAAYABgAEAAUABgAGAAUABAAGAAUABgAFAAYABQAFAAUABQAGAAYABQAGAAUABQAGAAYABgAEAAYABgAFAAUABgAGAAUABgAFAAYABgAGAAYABgAHAAcABgAHAAYABgAGAAYABwAGAAcABwAGAAcABQAHAAYABQAGAAYABQAGAAYABgAGAAQABwAGAAYABgAGAAcABgAGAAUABgAHAAYABgAFAAYABQAGAAYABgAHAAYABgAGAAYABgAEAAcABgAGAAYABgAGAAYABgAFAAYABQAFAAUABgAGAAYABgAGAAcABgAGAAYABgAHAAYABQAHAAYABgAGAAcABgAGAAYABgAFAAUABwAFAAYABQAGAAYABgAFAAUABwAGAAUABgAFAAYABQAGAAYABQAGAAUABgAGAAYABQAGAAYABwAFAAYABgAHAAYABQAHAAUABQAGAAYABgAGAAYABgAGAAUABgAGAAYABgAGAAcABgAGAAcABgAGAAcABgAGAAYABwAHAAcABwAGAAYABwAHAAYABwAIAAYABgAGAAYABgAGAAYABQAGAAYABgAGAAYABwAGAAYABgAIAAYABQAHAAYABwAFAAYABgAGAAYABgAGAAUABgAFAAUABgAFAAUABgAFAAUABgAGAAUABQAHAAYABgAGAAUABwAGAAYABwAHAAcABwAHAAcABgAHAAYABwAGAAgABgAGAAcABwAHAAYABgAHAAYABQAGAAYABgAGAAUABQAGAAYABQAFAAYABAAFAAYABgAGAAUABgAFAAYABQAFAAYABgAFAAUABQAGAAYABAAFAAUABQAFAAUABQAFAAUABgAFAAUABgAFAAYABgAGAAYABwAGAAUABwAGAAYABgAGAAcABgAGAAYABwAGAAYABwAHAAYABgAFAAcABwAFAAYABgAFAAYABgAGAAYABgAFAAUABQAFAAYABAAFAAYABQAFAAUABQAEAAUABAAEAAUABAAEAAQABQADAAUABQAEAAQABQAFAAUABAAEAAUABQAFAAUABgAFAAQABAAFAAQABAAFAAQABQAFAAUABAAFAAUABAAFAAMABAAEAAQABAAEAAQAAwAEAAQAAwAEAAQABAAEAAMAAwAEAAMAAwADAAQAAwACAAMAAwACAAMAAgACAAMABAACAAMAAgADAAMAAgADAAMAAgADAAMAAgABAAIAAwACAAIAAgABAAIAAgACAAIAAgACAAEAAgABAAEAAgABAAIAAQACAAEAAQABAAEAAQABAAEAAQABAAAAAQAAAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAAAAQAAAAEAAAAAAAIAAAAAAAEAAAD//wAAAQAAAP//AAABAP//AQD//////////wAA//8AAAAAAAAAAAEAAAAAAAAAAAAAAAEAAAABAAIAAAACAAAAAQACAAEAAQABAAIAAgABAAEAAQABAAIAAQABAAEAAQABAAIAAgABAAIAAwACAAMAAgADAAIAAgADAAIAAgACAAMAAgADAAMAAwACAAIAAQAAAAEAAQABAAQABAAEAAQAAgAAAPv/+//6//z/AwALABAADwALAP7/7//p/+v/9/8GABUAIQAeABkABgDk/8//1f/q//3/KQBHADMAJQAGAMz/r/+t/9H/FQBqAHUARQAfALP/d/+G/8X/PQCeAJAAQgATAK//W/9Z/3r/1v+nAGoBZAGiAFT/5/2H/bD+4QCoAnkCvAGSAAb+8fx7/eX+5gBpAuQCywEnAJf+5v3q/Xz+AQCgAW8CEwJ1ADH/Q/6j/Rv+GQBMAkkCnwLcABr+IP3g/Lb+DQBPA+kDRQJaAXz8Ov0n/jL8hv9+A6EEYQLdAVD/6vs5/Hr9QgBRAp0D6QGXAOL/df5L/gD+Ev92AcgBOwFwAFD/7P++/4v+C/29AAgCbAD6A7QCZ//U/cD8U/0V/r/+fAHoA80CTQLrAa0Aqv11++T71vtJ/gQFawjpBDkBR/3I+mz7Wf5FAJT/egLjAgICFgJmASoAzf0E/Vr7/vu9ADwEygTbBbQDQP9u+2H4SPrW/fwBegYTCB8FHgBX/Mn68/vJ/RoAGwEqAuUDpAN1AgEACP7q/JT7IPy//3EDlAUHBrkEAACZ/HT7TPl3/NP/hgKdBPMFKAZoAlgA+vsn+nX6F/0zAfMCMAY4BbIDNwJx/jD8gvsR/PX9WQGqBM0FMQXMAgf/xvwv+3H89/9IAx8E+wKQAkkBnf/g/bX9Hv6vALIEqARYAYz91fwa/rX+VgJ7BIUBv/9X/3f9z/w2/Q3+IgIWAwMBKQDt/1j6bPoT/V/5NAK4CgQDcv8D+Tb5yP8oBeAOKwyo/0ETsh2GDfDR57KI5pzxVQ+pRIFEsja1FoH0jtVaxPbXqesODvYldzUVKCsLXeqt0knPcNVv8EUJXCPJK9Uw2BuN8j7eftE921jtkgg0F5Ek/CUfEW/9BeAu2VXfi/IZBMkN/Bz4FO8GQfks7bzoL+6M/1YGgQpsDv4MBQWG/Q7/8/bZ9jcBxgbfCCwLGwN3/6n96/YR/X0ADAhBCEgGLgTbA2gF/P3GABcDWwPNBUIEkAQV/r367v+h/GT/PwHNAsYIVgSQAd3/Fv9z+679sQIC/BP9l/wd/6UCGgY4BgsETQW0/6/8KvjU+JP/VgA8AuABBAMwAaf9EvzP+sn+Af+j/rP+ygHgAnIBaf/y/Fj7HPwUAuUBUwDv/vD+Zf73/R4C2gBgALwBX/9//n38Mvx+/dv+OgFqA70Cff8L/oj8wvtnADIBCgREBOgA1ABM/7T/Of3e/sABGgFvAnAAmP+x/6b+DgLf/y/8df5w/5X/MgLAA54DKAV3AEr83PqK+bX7/P47AB0AxwJhAscBKwCv+5H8zv+q+MsFYfsj/RAIyv3n/i/5dwSQ/zEBrgJS8h790wPF/CACbgE9A4r+tgNbBpHy4PfPACAFQQYF/+X/8ADpA7QExvrv+84BxwAsAykDqP8a/Tb4Wvl7A14BIQA0BnMFWwNIBPH2Q/Ko+gQDNgQeBQ0HNgU7BYj9NPi39Vj8Pv4xASMH5wL7/53+ov+c/OX8YQEOAHz+LP8sAZD+wP4RAvkAqP+SAkcAlv31/8r88/sf/7z9bgDdBK0DaP5h/u79+vtqABIBngC4AD//uv66//P/SwAWAv0BkQELAaz+nv4g/fn9eQAqADf/AQARA0UDNAFs/wj+1f1R/lL/NgIAAaP/HADbARYDDgBa/vz9qf+GAPH+Wv8NAO0BrQEmAL4ANf+J/Xn+jv8rAbQCAAMJAoAA7v4b/gT+i/1k/j8BAgNFA5YBAQDA/mv8QfyQ/tkA3QK3A+ICtQF8/5f9yPwc/VL/UwEXAowB7gHWAGn/1P5D/uP+TgDXAMwBjAFL//n/WABkAHsBwwBu/lj9Nv6F/0kA5AGSABUB6wHL/6X+5/56/0kAywD1/iL+h/4IAB4BTAHaATUB2P/y/q3+zv5E/+H/oAEWAhoBBgDh/8X+4f4dABUADgAmAVIB9QASADL/ZP40/sv/jAFJAv8BUgAm/+n+Qf+M/SH+CQClAPcBzwLOArQB7f7n/cD9af1BAO8BAQIrAU8A6f/d/7X/IP9d/sIAkgKAAuv/jf2n/An+xgF0A84CDAKlALH+bf+G/rf9fwDQAUgC3QHyAJf/d/6t/m0AWwENAMP/zv/u/7kAYwCyAcEB3QBwAGP/1/4E/kj+jQB2AaEBtQHyAAoABwCT/xAAev/T/zgBygBLABYAy/8/AAQAaAClAdgAt/+2AO8BLgHH/yH/Yv4P/0MAngG0AeQATQHzANn/Pv+X/ln+0wBKApkBMwG4ADz/4v7M/04A1wAGAdMAkQAJAKT/hAByAdMADwBs/0H/4P7B/+8A7wAWAX0BLAF5AbwA+/8MAEP/vf5z/zMApwBOAUMBRQGqADUAKwAwAOX/Gf+Y/83/AgApAQkBcgC7/2L/6f+l/0UAcgD5/8QA+gCWACIAr/+4/3j/7f72/4wBgQGAAdYBLgDg/lf+1f7V/+0A6AE2AcsAiQCv/0//a/+L/yMB/gGIAbsA1v95/8j+3f5O/0kAnwEPAnMBBQBh/5b/9f8HAc8A7/8SAHcAXv9e/gf/DgCnAIoBvQGoADYA5P+T/6X/I/8GAMUA2gDGAHYAXQAVAFsAGwC0/9z/IAD8AGIB2ABx/+X+dP9X/1YAqgERAp8BXwDt/4T/zf7g/tH/bQHxAZIBAQErADr/Bf/v/hX/lADAAe4BbwH3ACIAtf/W/1//l/+o/5n/fABfAXoBTAHuABkAf/9k/5X/YwDTAJcA5AASAZwAGACB/6H/nP85/+L/tAB5AbwBcACK/2H/qf8AANoAFgGvAHgADAAjAAUAMADrAKgAwf+O/ysAUAAhAL3/wv+TAIsAIABzAOAA+gAbAXgAxP/K/nz/OgB+/4D/sAC4AcUBdgElADn/B/+S/jP/DAGyAfsBywHXAMT/ff41/nH/VQDuAKIBhwFGAVQAfP+1/8L/AwDx/7L/cAATARsBvwAkAMz/WP9r/6n/qP8KAPcAQAFNADEAZAAMAP3/XADA/0b/ff8qAOgAGAEnAfcA1P8x/8n/HQA+AAAANwB1AIMAYACHAGkAJABUAN7/yv8aALH/s/8ZAPMAzgBVAMQAbgCNAEsAnP+6/97/CQBz/6z/ewA0AdQBOwHY/2P/mP+K/wf/Zv8aAGEBRgLZAf8A6//Q/sL+fP+e/x4AsQBrAeABHQFdAI7/6/5K/w4AzgCQAEsAogClAFcAwf+9/6D/YAAjASoBygB8/yX/C/+K/6kAWwGjAYwBWABX/wX/2P5n/xwARwAvAH8AlQDlAHsA7/+4/6//hv/l/6AAcgA5AOD/ZACmAEoAzv+E//r/WwAkAMj/0f9WAEYABABXALUA+gDdACwAmP9S/1P/ZP/l/6YAGAF9AbsARv/p/k7/nf/9/4cANgEHAXIAJQDP/8D/7/80AIgASQDP/83/PQBAAD4AbQAdAMf/1f9pAJ4A5QCoAOT/xP95/zn/h/9sADMBAQHTAGAAnv9q/2n/a/8oAIsAdQDcAO0AMwBz/1v/nf87AJ8AoAByAEIAGADx/2r/nP9HAFwAigDmAMoA8P84/3D/4v9CALAA4ACxAIsAKACS/xn/RP/n/5gA3ACbAFEA+/+4/7D/lv9YAPUA4QDQAHAA6v9+/0f/T//A/2IA0QBiAFoAXgBDAK7/V//2/1cAnwB6AFAAiAAuAHP/Q/88/5X/hQAGAQcBiAA3AAwAj/9f/2T/tv9qAO8AiQBKAEQA8v/s/+P/n/9b/13/6v+EAKQAuABuAPX/tP/a//L/9v92AEsAGwAxAKr/Sf+y/24AfwA3ABwAKwA5AA4Asf/S/7//yf88AKIAmgBIALX/Vf+q/1AAzgC/ALYATwBv/2b/f/98//X/VQBXAIUAlAA4ADIA3f93/8H/GQBJAG8ANQC//8n/CwA2AIEALQDs/wwAKwAYAKb/jf/l/2EArwByAAkACAARANr/kf+b/woATwBLAB0Av//P/+r/BQBcAKwAYQAHAMD/jv+a/5b/+v9ZAC0AFgB6AJAALQDy/9H/0P/Z/zoAdwDz/5X/kf+l/yAAfwCYAG8AOgD2/33/VP99/xkAoQDOAOUAlgAWAFH/5/47//X/nQDTAPAAhgCq/zn/aP+k/+z/iQCOAGsAcQA0ABQAuv9Z/8X/VQBRAPT/xf8GAOz/EwBzAGgASABLABMAn/+X/8L/5/83AFUAKADr/7D/gv/o/0QAbQBhACAADgDp/9z/zf8UAPb/pP/1/0EAKgAGADYATgBjAB8Avv/G/9D/1f/c/xoAPgAgAE8APgAaACYAJQDW/9H/1/8HACgA4P+0/9L/GwBYAGwAHQDx/+H/IQBqACAA3v/L/9T/3v/2/xIA+v8gAHMAZAA6ADQA7f/2/xYA9//R/wEABQC7/+j/JgALAP//PgAcAO3/7v8zAFkAKQABAAkASQA5APT/v/+h/8j/OgB5AEEAEAAEAOf/9P8aAB8A+//U/+7/EgA8ADgAQACQAHQA5/+Z/43/qv/x/ywAOgANANX/5v8jAEEAPwBcACgAyf/a/xQAHQDp/9z/AQDY//b/FwALAE0AYwAZAOH/nv9//+L/EQAiAGYAfQBoADkAyv90/4D/q//M//P/GABrAKEAhAAyAMz/oP99/3b/zv9SALQAtgBWAMv/df9Y/3b/xv9TAMMAsACFACYA2P+g/4r/kv+6/zwARwBHAEkAFADy/83/zv/s/xcAQgBlAFUALQDv/8T/vP/F/8z/2v8eAF0AgwBOAO//rv+l/5j/sv8gAIEAhABAAAwA4/+p/7P/4f8AAAwAIAAYAOT/5f/0/wIAIAAWABsACAAXAEUABwDi/9//BQABAPz/6P/R/xQARQBNADQAAgDw////4P/A/9D///8yAB4A6f8BACkACwD4/xgARwAxAO3/+//r/+X/7v/R/wAAPQAmAAEALgAwAAoA8//q/+3/yv/N/wsAPwBEABIA3P/Q/+H/HQBHAE0AIgDg/8f/sf/I//j/DwA/AFgARwDk/8j/x/+l/7H/6v8+AHQAegBSAPP/lv+r/9v/1//A/+3/OgA8AFMASQAIANP/1v/s/+3/7f/S//P/MQBAAEkANwABAOf/7P/o/9v/yP/T//z/BAAeADgAQAAzAOr/yP/o/xYAEwDx/wcAFwDv/7z/qv/r/ysAOwA8ADUAHgAeAO//s/+s/87/CgD5/xIAPQAXAA0AFADx/7z/0f8FADwAQwAiADAAHwDg/8r/uf+2/9v/BAAlAFYAegBgAAYAt/+U/7X/BwBIAFAAGQDZ/9j/4//w/yMAUABWABQAsf+v/9H/vv/z/0EAYwBJADEA+v/O/97/4v8BAA4ACwAXABUA8P+6/7j//P9FAFEAQQAhAAkA6f+//77/rf/L/yMAYQB+AE8A///H/5z/kv++/+3/LwB3AI0ATwDT/5D/hf+p/+j/GABUAEoAIgAWANT/pf+6/9z/GwBIAEkALgAQANz/rv++/+b/BQAnADwALgADAMP/xv/Q/9f/9//4////DgA/AEoAFADt/+X/6f/6/wMAEAAXAPb/3f/c//f/CgAYABgAGQD2/9L/5v8CABMAFAAaAAMA3v/c/+f/0//y/xcAPQAyAAkA/v/p//n/8P/V/9f/7v8IAAYACAAvAEEAMwAFAM3/pf+s/+j/IQBKAGMAVwAcAN7/rf+j/8T/+f8SADMARQAaAPr/7P/j/+b/BgAPABAAHQARAAAA+f/1//T/7P/p/wgAHAAKAPr/5//v/woAHwAbABcAFAD3/+T/7v/v//7/FAAtADkAHQD7/+L/2f/i//r/CQAZABMA5//k/+3/AAAcADUANgAEAOr/+P/0/+r/1//c/wgAFgAWACIAIwACAO//6//h/+T/8P8LABcAFQAPAAwAIQApAPv/1P/X/+D/DQA+ADoAFwD3/9v/yv/f/+T/8/8pAFIAUwA1APr/xv+8/8j/+P8cADUAKwAeADAAFADs/9n/vP/J//z/HQAOABUAHQAZAAUA7v/v//P/DQArAC4ADwDw/+r/8/8FAAQAAgD//+3/2v/p/xAANwBGACMAAADl/9//5v/q//3/GAAVAPr/9//2/wUADwD7//z/FAAJAP//CgALAAIA7//W/+D/9/8GABYAIwAaAAYA+//r/93/6//v//H/FQAyAC4AGAAKAO7/0P/N/9H/6v8aAEMAOwASAPr/3v/J/9D/7//8/xgANgArAAwA6P/d/+r/6P/1/xMAHAAOAOz/2//T/+b/DAAeABsAEQAGAOb/4P/1//H/8P8DAAsA8f/m//D/8f8BAA4A/v/7/woABQDz//L/5v/e//b/FQAiACsAHwADANr/zf/f//H/7v/0/xIAIwAvACcADwDn/9j/2f/t/w4ACgARABIA9//k/9v/+/8MABQAIwAHAPH/9//+/+f/6f/+/woAEAAOABcA///l/+X/6//4/wIAAQAHABMACAD9/wEAAQDx/93/1P/d/+L/+P8iADQAKQAjABEA4P/A/8P/9/8ZABoAAQDk/+7//f////f/9/8AAAYAEwAeAA4A+P/w/+H/5//2/wEACQAOABQABAAEAAAA7v/5/wIA7v/m/+j/7P///xsALAAcAAoA9P/d/9b/0P/b/wIAKwAvABkA+v/c/9D/2v/2/wcAHgArABsA+v/b/8L/xf/s/xMAJwAsACAADwD9/9//xv/L/+P//v8nAD0ALAAHAOv/0//N/9//+f8WACsALAAXAPr/6f/k/+L/4f/w/wkAFAAZAB0AEgACAP//9v/c/9n/5/8AABwALAAoABIAAgDu/+L/3//e/+j//f8hACoAIQAXAP//7f/m/+T/5v///yEAKwAOAP3/+//z/+b/5P/7/woAFwAeABoABQDi/9H/3v/v////IwAwACEAAgDq/+f/4P/i//H/BgAZABgAAgDq/97/9P8TABkADwD2/+j/6v/u//r/EAATAAAA+v8BAPn/9v/4//3/BgANAAcAAQD2//n//f/v//H/BAARAAwADAAOAAMA+P/x//X/+P/3//r/CwAaABYAGgANAPD/8P/t/+P/+v8OAA8ADgAIAO//4f/t//f/AgARABIADwAEAPf/9//5//X/9//3//X/7P/3/wsADQALABkAFQD8/+z/4f/h/+r/CwArAC0AFQD7/+f/3//g/+n//f8VACUAHwAOAP3/6//w//D/6//x//n/DQAQAA4A///t/+v/7f/5/wUADAAYAA8A9v/x//X/8P/+/xMADwD///n//P/5////AQDv/+3//P8KABIAFAADAPn/+//1/+v/7f8FAAkAAwD///P//f8GAAUADwAOAAAA9v/z//f//P/7/wUACwANABEABQDu/+D/4P/l//r/FgAjACAACQDz/+v/6f/y/wQADAAGAAEA+//6/wEABAD9//T/8f/w//z/CwAMAA0ADQD//+v/2f/f//X/BgATABkAFwAEAO//4P/e/+r///8RABMACgABAPn/7//v//H/+P8HAAoABgD+//T/8v/4/wAA/f/8//3/AwAJAAoACQD///D/7P/v//L//v8HAA0ACgD///z/+P/3//7/9f/1/wEACAAEAAkAAwD2/+//6v/z//f/+f8DAAoABgACAAoACgAAAPb/7P/u//n/+/8AAAsADwAHAPr/8//v//n////6//n/AQAIAAYAAwD6//b/+v/8//z/BAD//+7/7//4/wEABwAEAAAA+//w/+v/9v/+/wEABgAGAAEA+P/r/+X/7//8/wQABAAGAAIA9f/x//L/7//0/wMACAD/////AgDz/+r/8f/0/wEAEgANAPr/6//r//D/9v8JABgAFAD+/+H/2//h//L/BAAMAAwACQADAPD/6P/r/+3/8v8DAA8AAwDz//L/8//5/wAA9P/v//L/7//w//z/AgD//wQABQD6//H/7v/y//H/9f8FAA4ABgD5/+3/6f/0//v/AgAEAP7/9P/4/wEA/f/8//7/9P/s/+7/9f/2//T//v8HAAsADQD//+z/6f/w////CAAIAAoA///s/+b/6v/5/xAAGAAMAPz/7f/m/+b/7P/5/wQADgATAAkA+//4//H/5v/k//D/+/8LABgAEwAEAO3/3P/e/+3/+/8HAAwACQAIAPz/7v/q/+v/8P/6/wAABAAKAAgA/P/w/+z/7f/2//z//P8AAAEA+//5//f/9f/1//f//v/5//L/+v8CAAgABwD8//P/+P/7//v/+//3//T/8//3//X/+/8DAAEAAQADAPr/8//z//z//f/8//3//f8AAP7/+f/4//n/9v/5////+//1//X/9f/9/wcACAACAPr/8//w/+//+v8GAAUAAAD8//f/7v/u//j//P8BAAoACAD7//X/8//1//X/9P/4//z/AwACAAAA/P/y/+//9P8AAAYAAQD9//r/9//2//X/9//7/wEABQD+//v//P/7//b/8v/3//3/BQALAAYA/P/x/+n/7P/5/wQADQAOAAgA/v/0//D/7v/z//3/BQAPABMACQD7//P/8P/y//j//f8AAAMABgAKAAcAAgD7//P/7v/0//3/BgAPAAwABQABAPb/7P/w//r/AwAIAAkACQACAPj/9P/2//j/+P/6////BQAKAAQA/v/9/wAAAQD6//n/+//1//r////8//7/BwAEAP7/9//x//b//v8DAAYABAD3//L/9f/8/wgADAAKAAIA8//q/+7/9P/6/wUADQAQAAoA///z/+3/7f/y//r/AwALAA0ABAD4//D/7P/w//j/AAAEAAcAAQD4//L/7//z//X//P8CAP7/+P/8//3/9f/0//X/+v/7/wEAAQDy/+//8v/x//r/AQACAAIAAwD9//L/7f/u//X/+v/7//7/AQACAPv/8v/w//f//P/6//r//P/7//f/9v/z//T//P8AAP///v/5//j/9P/w//b/+f/5//n/+v/+//z/+v/6//j/9f/4//v/+f/4//j/9//3//r/+v/4//b/8v/0//n//v/+//j/9P/x//H/9/8AAP//+f/1//T/8f/w//T/+P////7/+f/5//X/8P/v//H/8//0//v//P/8//z/+f/y//L/9f/5//r/9//0//X/9f/0//b/9//4//n//P/9//b/8P/v//H/9//5//3/+//6//z/+P/z//H/7v/z//n/+//8//z/+v/z//D/8P/w/+//+P/9//z/+f/4//b/9f/3//f/+P/z//H/9f/2//X/9//6//n/+P/4//L/7//w//D/8v/1//z//v8AAPn/8P/t/+z/8P/4//7//v/4//L/8f/y//P/8//1//f/+f/7//j/8v/y//X/9//7//v/+v/4//j/9f/s/+3/8//7/wIAAwD///v/8f/o/+r/8P/6/wUACQAFAPv/8v/t/+7/8v/6/wAAAQD8//b/+P/5//n/+v/6//b/8v/w//X///8EAAMA/f/6//j/8//0//n/+//+/////P/5//r/+P/2//j/+//9//z/+//4//f/+P/+/wIAAwABAP3/+//4//f/9f/4//7/AgABAP7//v////7/+f/5//7////8//3///8AAAMAAgD+//r/+P/5//r///8DAAUABAABAAAA+//5//v/+P/8/wAABgAHAAYAAAD4//b/+//+/wEAAQADAAMAAAD7//j/+f/8/wAAAQAFAAUAAQD///7//f/6//r///8EAAQABAAAAP3//v/8//r//v8DAAcABgADAP3/9//5//3/AwAHAAYABAABAPz/+v/8//7/AgAFAAoACQADAP7/9//3//7/BQAGAAgABwAAAP3/+v/9/wMABwAIAAcABQACAAEAAAD+//7/AQD//wIABQAEAAMAAwABAP//AQABAAQACgAKAAYAAgD+//3///8BAAMABQAEAAQABAACAAQABAACAP////8DAAYABQABAAAA///+/wEAAwAJAAwABwAAAPz/+v/+/wMABgAJAAkACAACAP7//f/7//7/BAAGAAUABgAEAAQAAQD8//z///8BAAYACwAHAAUAAgD+//3/AgAHAAYABwAHAAMAAQAAAP////8CAAYABwAEAAIAAAACAAMAAwAIAAwABQD///z/+//7/wIABgAHAAgABgACAP3//P///wMABAAEAAQABQAGAAIA/v/+/wAAAwAEAAYAAgD//wEAAgADAAEA//8AAAAAAgADAAIABAAGAAQAAQD+//7/AAAAAAIAAgADAAIABAAHAAUAAAAAAP3//v8BAAQABwAJAAYA///9//z/+//+/wMACAAIAAUAAQD9//v//v8BAAEAAgAGAAYAAwACAAEAAgADAAIAAQABAP7//v8BAAMAAwAEAAEAAgACAAAA//8AAAIAAQACAAIAAQACAAEA/f/8//3/AAAEAAQAAwAAAP//AAAAAAEAAwAEAAIA//8BAAEAAgACAAUAAwAAAP///v8BAAUACAAGAAQAAQD+//3/AAABAAUACgAHAAQA/v/8//v///8DAAYACgAJAAMAAAAAAP3//v8AAAMABgAEAAUAAgABAAIAAgAAAP7//v8AAAIABwAIAAcABAABAAEA/v/9/wAAAwAFAAgABgAEAAQAAAAAAP//AQADAAYABwAFAAQABAADAAEAAAAAAAMABQAFAAYABwAEAAIAAAABAAIABQAGAAYABQAEAAMAAgADAAMABQAHAAcABgAFAAAAAAACAAUABgAIAAcABwAHAAYABQADAAIAAgAEAAQACAAKAAoABgADAAMAAgAEAAcABwAJAAkACQAFAAUABQAHAAgABgAHAAYABwAIAAoACQAGAAcACAAIAAYABQAEAAcACQAKAAwACwAJAAYABQAFAAcACwANAAwACwAHAAQABQAHAAsADAANAAwACwAIAAYABQAGAAkADAAMAAoACQAIAAkACgALAAsADAAKAAkACgAHAAcACgALAA0ACwALAAsACwALAAoACAAJAAsADQANAA8ADwAMAAsACwAKAAoADAALAAwACwANAA8ADQAMAAsACgALAAsAEAARAA8ADQALAAoADAAPAA8AEQAPAAwACgAMABAAEQAQABAADwAOAA0ACgAKAA0AEAATABUAFAAQAA0ADAAJAAoADQARABEAEwAUABEADgAMAAsADAARABMAFQAUABAADQAMAA0ADQARABMAEgASABAAEQARAA8AEAAOAA4AEAAQABEAFQAVABUAEQANAAsADgARABMAFAAUABMAEQAQABAAEAARABEAEgARABEAEQATABMAEwAVABQAEwASABIAEgATABMAFQAXABUAEwARABEAEQAQABEAFAAZABkAFwAUABAADgAQABEAFAAXABcAFwAXABQAEgATABIAEQASABQAFQAYABgAFgAUABEAEwASABQAFgAYABkAFwAVABMAFQAVABQAFAAUABQAFAAWABcAGAAYABYAFAAUABIAFAAVABgAGQAXABYAFAAUABQAFgAXABgAFgAXABcAFwAWABcAFgAWABkAGAAYABcAFQAWABUAFgAYABcAFgAVABUAFQAWABkAGQAZABkAGAAVABYAFgAXABkAGQAYABcAGAAWABYAFwAWABcAFwAZABgAFwAWABUAFgAXABYAFQAXABcAGAAYABgAGQAaABgAFgAXABUAFgAYABkAGQAZABoAGgAbABgAFwAYABcAFwAYABsAGwAaABsAGQAXABcAFgAXABgAGgAcABsAGQAXABcAFgAYABgAGgAbABkAGQAZABgAFwAWABUAFQAYABkAGwAcABoAGQAXABYAFwAaABoAGgAaABsAGgAXABcAFwAYABoAGwAbABkAGAAYABUAFgAXABcAGwAaABkAGQAXABUAFgAZABsAGwAaABcAFwAXABcAGAAZABoAGgAaABkAGAAZABcAGAAYABoAGgAaABwAGwAaABYAFwAYABkAGQAbABoAGwAbABkAGAAZABoAGAAZABkAGQAcABwAGwAZABgAGAAYABoAGgAaABwAGwAbABoAGQAZABgAGAAZABoAGQAZABsAGgAZABgAGAAYABkAGgAZABkAGQAZABkAGQAZABkAGgAZABgAFgAWABYAFwAYABgAGgAaABcAFwAVABUAFgAXABkAGgAXABcAFQAUABUAFgAWABcAFwAXABcAFwAWABYAFAAWABcAGAAXABcAGAAXABcAFQAWABgAGAAYABgAGAAXABcAGAAWABUAFQAXABcAFwAXABgAGAAWABUAFgAXABYAFwAZABkAFwAWABUAEwAWABgAGQAaABkAFgAWABQAFQAWABYAFwAXABgAGAAXABUAFQAWABYAFwAWABYAFwAYABYAFwAXABcAFgAVABYAFQAVABYAFgAXABgAGAAWABYAFQAVABYAFgAWABgAFwAXABcAFwAVABQAFQAVABYAFQAVABYAFgAVABQAFAAUABQAFQAWABcAFgAVABQAEgAUABUAFgAXABYAFgAWABUAFQAUABQAFAATABQAFQAVABUAFQAVABUAFgAUABUAFQAUABYAFgAVABQAFQAUABQAFAAUABYAFgAWABUAFAAUABMAFAAUABUAFgAWABUAFQAUABQAFAAUABQAEwAVABYAFQAVABUAFAAUABEAEwAUABYAFgAVABUAFAAUABMAFAAVABQAFAAUABUAFQAUABUAFAATABQAEwAUABUAFgAVABUAFAASABIAEwAUABUAFAAVABMAEgASABIAEwAUABUAFAAVABUAFAASABIAEgATABQAFAAUABUAEwASABIAFAAUABIAFAATABMAFAAUABMAFAAUABMAEwARABIAEwATABMAEwATABIAEgASABQAEwASABEAEgASABIAEgATABMAEgAUABMAEgARABMAEgARABEAEgATABMAEwASABIAEQAQABEAEAATABQAEwATABEAEAAQABAAEQATABQAEwATABIAEAARABEAEAARABIAEQASABIAEQARABAAEQAQABAAEQARABIAEgAQABAAEQARABAAEAAQABEAEQARABAADwAQAA8ADwARABAAEAARABEAEQAQAA8AEAASABEAEQAQABAADwAQABEAEQARABIAEQAQABEAEAAPAA8AEAAQABEAEgASABAADwAPAA4ADQAQABEAEQARABEAEAAOAA4ADgAPABAAEQAQABAAEAAPAA4ADgAOAA8ADwAQABAADgAPAA4ADgAPAA8ADgAOAA8ADwAOAA8ADwAQAA8ADQAOAAwADQAOAA8ADwAPAA8ADwAQAA4ADgAOAA4ADgAPAA8ADwAOAA4ADgANAA0ADQAMAA0ADgAQAA8ADwANAA0ADQANAAwADwAQAA4ADgAOAA0ADQAMAAsADAAMAA0ADgAOAA0ADgANAAwADQANAA0ADQAOAA4ADgAMAAwADAANAA0ADQANAA0ADQANAAwACwAMAAsADQANAAwADAANAAsACwANAAwADAAMAAsADAALAAsACwALAAsACwAMAAwACwALAAoACgAKAAwACwALAAwACwAKAAkACQAKAAsACwALAAsACwALAAoACgAKAAsACgAKAAkACQALAAsACwAKAAkACQAJAAsACgAKAAsACwAKAAkACQAJAAkACAAKAAoACQAJAAkACQAIAAgACQAJAAkACgAJAAkACQAJAAkACQAJAAkACgAJAAkABwAIAAkACAAIAAgACgAKAAgACQAJAAgACAAHAAkACgAIAAkABwAHAAgACQAJAAgACAAHAAcACAAJAAkACQAKAAkACAAHAAcACAAIAAkACAAIAAoACAAIAAkACQAIAAkACQAHAAgACQAJAAkACAAHAAgACAAHAAgACgAJAAgACAAIAAgACAAIAAgACAAJAAoACQAKAAkACAAIAAgACQAJAAkACAAIAAkACAAIAAgACAAJAAkACQAJAAgACAAJAAgACQAJAAkACAAHAAcACAAIAAkACAAIAAoACQAHAAgABwAIAAkABwAJAAkACQAIAAcACAAHAAcACAAIAAgABwAHAAkACAAHAAcACAAHAAYACAAHAAcABwAHAAcABgAHAAgACAAIAAcABwAIAAcACAAHAAcABgAGAAcACAAHAAcACAAIAAcABwAHAAcABwAHAAgACAAHAAcABwAGAAcABgAGAAgABwAHAAcABgAGAAUABwAGAAcACAAIAAYABgAFAAYABwAGAAYABgAGAAcABgAGAAYABgAHAAQABgAGAAcABgAGAAYABgAHAAYABgAGAAUABQAGAAcABwAFAAYABQAFAAYABQAFAAYABgAGAAYABQAEAAUABQAFAAUABAAFAAQABAAEAAUABQAFAAYABAAFAAUABQAFAAQABAAFAAYABAAFAAUAAwAEAAQABQAGAAUABgAFAAQABQAEAAQABQAFAAUABAADAAMABAAEAAQABAAEAAQABAADAAQAAwACAAIAAwADAAMAAwAEAAMAAgAEAAQAAwACAAMAAwADAAMAAgADAAIAAgACAAMAAwADAAMAAgADAAMAAwADAAIAAgACAAIAAgADAAMAAwADAAMAAQACAAIAAQACAAIAAQACAAIAAgACAAAAAgABAAEAAgACAAMAAgABAAAAAQACAAIAAQABAAEAAAABAAAAAAACAAEAAQABAAAAAQAAAAEAAQABAAEAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAEAAAABAAEAAQAAAP//AAAAAAAA//8BAAAAAAD///////8AAAAAAAAAAAAAAAD//////////wAAAAD/////AAAAAAAAAAD///////8AAAEAAAAAAP7///////////8AAAAAAAD/////AAAAAAAA//8AAP///v8AAAAAAAAAAAAAAAAAAP//AAAAAAAA//8AAAAAAAAAAAAAAAAAAAAAAQAAAP//AAABAAEAAAAAAAAAAAABAAAAAQACAAAAAQABAAAAAQAAAAAAAAAAAAAAAQACAAEAAQABAAEAAQADAAEAAQACAAIAAQABAAEAAQABAAIAAgACAAEAAQACAAAAAQACAAEAAwABAAEAAwACAAEAAQACAAIAAgACAAIAAwACAAIAAgACAAIAAwADAAMAAgADAAIAAwACAAMAAwACAAQAAwADAAIAAgADAAMAAwAEAAMAAwAEAAMAAwAEAAQABAADAAMAAwAEAAQABAAEAAQABAAEAAUABAADAAUABAAEAAQABAAEAAUABAAFAAUABAAFAAUABAAEAAQABQAFAAUABQAEAAQABQAFAAUABQAFAAUABgAFAAUABQAFAAUABQAFAAUABgAGAAUABQAFAAUABQAEAAUABgAFAAUABQAFAAUABgAFAAUABQAFAAUABQAGAAYABQAGAAYABgAGAAYABgAGAAcABQAGAAYABgAGAAYABwAGAAcABwAGAAYABwAHAAcABgAGAAcABgAGAAYABwAHAAcABwAGAAYABwAHAAcABgAHAAcABwAHAAcABgAGAAYABwAHAAcABwAHAAcABwAHAAcABwAHAAgACAAHAAcABwAIAAcABwAIAAcABwAGAAcABwAHAAgABwAHAAgACAAHAAcABwAHAAgABwAIAAgACAAHAAcABwAHAAcABwAHAAcABwAGAAgABwAIAAcABwAGAAYABwAHAAcABwAHAAcABgAHAAcABwAIAAcACAAHAAcABwAHAAcABwAHAAcACAAHAAcACAAIAAcACAAHAAcABwAHAAgACQAHAAcACAAHAAcABgAGAAgABwAHAAcABwAHAAYABwAHAAcACAAIAAcABwAHAAcABwAHAAcABgAHAAcABwAHAAcABwAHAAUABgAGAAcABgAGAAcABwAHAAYABgAHAAYABgAHAAcABwAGAAYABgAGAAcABgAGAAcABwAGAAcABgAFAAYABgAGAAYABQAGAAYABQAGAAYABgAGAAYABgAFAAYABgAFAAUABgAGAAYABQAGAAYABQAFAAYABgAGAAUABgAGAAUABgAGAAUABgAGAAYABgAFAAUABgAGAAYABgAGAAUABgAFAAYABgAFAAUABQAGAAYABQAGAAUABgAGAAYABgAFAAYABgAGAAUABgAGAAUABgAFAAUABgAGAAUABQAGAAYABgAGAAYABgAGAAYABgAGAAYABgAGAAYABQAGAAYABQAGAAYABQAGAAYABgAFAAUABgAGAAUABgAGAAYABgAFAAUABgAGAAYABgAGAAUABQAGAAYABQAGAAYABgAGAAYABgAFAAYABgAGAAYABgAGAAYABgAGAAYABgAGAAYABwAGAAcABwAGAAcABgAGAAYABgAGAAYABgAHAAcABgAGAAYABgAGAAcABgAGAAYABwAGAAYABgAGAAcABwAGAAYABwAGAAcABwAGAAcABgAHAAcABwAHAAYABwAHAAcABwAHAAcABwAGAAcABwAHAAcABwAHAAcABgAHAAcABwAHAAcABwAIAAYABwAHAAcABwAHAAgABwAHAAcABwAHAAcABwAHAAYABwAIAAcABwAHAAcACAAHAAcABwAIAAcABwAHAAcACAAHAAcABwAHAAcABwAHAAcABwAIAAcABwAIAAcABwAIAAcACAAHAAcABwAHAAcACAAHAAcABwAHAAcABwAHAAcACAAHAAcABwAHAAcABwAHAAcABwAHAAcABwAHAAcABwAHAAcABwAHAAcABwAHAAcABwAHAAcABwAHAAgABwAHAAcABwAHAAcABwAIAAcABwAHAAcABwAHAAcABwAHAAcABwAHAAcABwAHAAcABwAHAAcABwAHAAcABwAHAAcABwAHAAcABgAHAAcABwAHAAcABgAGAAYABwAGAAYABwAGAAYABgAGAAYABwAGAAYABgAGAAYABgAGAAYABgAGAAUABgAGAAUABgAGAAUABgAFAAYABgAFAAYABgAGAAYABgAGAAYABQAGAAYABgAGAAYABQAGAAYABQAGAAUABQAGAAYABQAFAAYABgAFAAUABgAGAAYABgAFAAUABgAFAAYABQAFAAUABQAFAAUABQAFAAUABQAFAAUABQAFAAUABAAFAAUABAAFAAUABQAFAAQABQAFAAUABQAFAAUABQAFAAUABQAFAAUABQAFAAUABQAFAAUABQAFAAUABAAEAAQABQAEAAUABAAEAAUABQAEAAUABQAFAAUABQAFAAUABQAFAAUABQAEAAUABQAFAAUABAAEAAUABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAADAAQABAAEAAQABAAEAAQABAAEAAMABAAEAAQABAAEAAMABAADAAMABAAEAAMABAAEAAQABAAEAAMABAAEAAMAAwADAAQAAwADAAQAAwAEAAMAAwAEAAMAAwADAAMAAwADAAMAAwADAAQAAwADAAMAAwADAAMABAADAAMAAwADAAMAAwADAAMAAwADAAMAAwAEAAQAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMABAAEAAMABAADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAIAAwADAAIAAwADAAIAAwACAAMAAwADAAIAAwACAAIAAgACAAIAAgACAAIAAgACAAIAAgACAAIAAgACAAIAAgACAAIAAgACAAIAAgACAAIAAgACAAIAAgACAAIAAgACAAIAAgACAAIAAgACAAIAAgACAAIAAgACAAIAAgACAAIAAgACAAIAAgACAAIAAgACAAIAAgACAAIAAgACAAIAAgACAAIAAgACAAIAAgACAAIAAgACAAIAAgACAAIAAgACAAIAAgACAAIAAgACAAIAAgACAAIAAgACAAIAAgACAAIAAgACAAIAAgACAAIAAgACAAIAAgACAAIAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAgABAAEAAgABAAIAAQACAAEAAgABAAIAAQACAAEAAgABAAIAAgACAAEAAgABAAIAAQACAAEAAgABAAIAAQACAAEAAgABAAEAAQABAAEAAQABAAEAAQABAAEAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD//wAAAAD//wAA//8AAP//AAD/////AAD//wAA//8AAP//AAD//wAAAAAAAAAAAAAAAAAAAAD//wAA//8AAP//AAD//wAA//8AAP////8AAP//AAD//wAAAAD//wAAAAAAAAAAAAD//wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEA');
snap.preload='auto';snap.volume=.65;
let elapsed=0,playing=false,started=0,raf=0,cued=false,lastFrame=-1;
function stop(){playing=false;cancelAnimationFrame(raf);play.textContent='연출 재생';}
function frame(now){if(!playing)return;const old=elapsed;elapsed=Math.min(DURATION,now-started);
 if(!cued&&old<SNAP&&elapsed>=SNAP){cued=true;if(mute.checked){snap.currentTime=0;snap.play().catch(()=>{});}}
 // 1600×1000 source is updated at 30fps; the frozen scene is warped without re-uploading it.
 if(now-lastFrame>=1000/30||elapsed>=DURATION){render(elapsed);lastFrame=now;}
 if(elapsed<DURATION&&root.isConnected)raf=requestAnimationFrame(frame);else stop();
}
function start(reset){if(reset||elapsed>=DURATION){elapsed=0;cued=false;snap.pause();snap.currentTime=0;}if(playing)cancelAnimationFrame(raf);playing=true;started=performance.now()-elapsed;lastFrame=-1;play.textContent='일시정지';raf=requestAnimationFrame(frame);}
play.addEventListener('click',()=>{if(playing)stop();else start(false);});
replay.addEventListener('click',()=>start(true));
seek.addEventListener('input',()=>{stop();elapsed=Number(seek.value);cued=elapsed>=SNAP;snap.pause();render(elapsed);});
mute.addEventListener('change',()=>{if(!mute.checked)snap.pause();});
initGL();render(670);elapsed=0;seek.value='0';time.textContent='0.0 / 7.8초';
return {render, dispose(){stop();snap.pause();freeGPU();if(gl){gl.getExtension("WEBGL_lose_context")?.loseContext();}gl=null;src.width=1;src.height=1;}};
})();

  }},
  "storm-bringer": {duration:6800, rootId:"jake-review", html:"<div id=\"jake-review\">\n  <div class=\"jk-stage\" aria-label=\"제이크 워커 스톰 브링거 각성 연출\">\n    <canvas class=\"jk-lightning\" width=\"1600\" height=\"1000\" aria-hidden=\"true\"></canvas>\n    <div class=\"jk-name\" aria-hidden=\"true\">\n      <div class=\"jk-rarity\">U L T I M A T E &nbsp; R A R E</div>\n      <div class=\"jk-ko\">제이크 워커</div>\n      <div class=\"jk-rule\"></div>\n      <div class=\"jk-alias\">스톰 브링거</div>\n      <div class=\"jk-en\">S T O R M &nbsp; B R I N G E R</div>\n    </div>\n  </div>\n  <div class=\"viz-row jk-controls\">\n    <button class=\"btn btn-primary\" type=\"button\" id=\"jk-play\">연출 재생</button>\n    <button class=\"btn\" type=\"button\" id=\"jk-replay\">다시 재생</button>\n    <output class=\"text-small tabular-nums\" id=\"jk-time\">0.0 / 6.8초</output>\n  </div>\n  <input class=\"form-range\" id=\"jk-seek\" type=\"range\" min=\"0\" max=\"6800\" step=\"10\" value=\"0\" aria-label=\"연출 재생 위치\">\n</div>", css:"\n#jake-review .jk-stage{position:relative;aspect-ratio:8/5;overflow:hidden;isolation:isolate;container-type:inline-size;background:#030815}\n#jake-review .jk-lightning{position:absolute;inset:0;display:block;width:100%;height:100%;pointer-events:none}\n#jake-review .jk-name{position:absolute;left:0;right:0;top:50%;text-align:center;color:#fff;transform:translateY(-50%);pointer-events:none;opacity:0;font-family:system-ui,\"Noto Sans KR\",\"Malgun Gothic\",sans-serif;text-shadow:0 2px 10px #000,0 0 24px #4389ff88}\n#jake-review .jk-rarity{font-size:clamp(8px,1.55cqw,17px);font-weight:500;letter-spacing:.17em;color:#b0d2ff;white-space:nowrap}\n#jake-review .jk-ko{font-size:clamp(27px,7.6cqw,81px);font-weight:850;letter-spacing:.095em;line-height:1.18;margin:.9cqw 0 1cqw;padding-left:.095em;color:#fff}\n#jake-review .jk-rule{width:64%;height:1px;margin:0 auto 1.5cqw;background:linear-gradient(90deg,transparent,#477dff 20%,#ecf8ff 50%,#48c6ff 80%,transparent);box-shadow:0 0 9px #79baff}\n#jake-review .jk-alias{font-size:clamp(15px,4.4cqw,47px);font-weight:750;line-height:1.25;letter-spacing:.16em;padding-left:.16em}\n#jake-review .jk-en{font-size:clamp(8px,1.55cqw,17px);font-weight:500;letter-spacing:.19em;color:#b9d8ff;margin-top:1.6cqw}\n#jake-review .jk-controls{margin:12px 0 6px;gap:10px}\n#jake-review #jk-time{margin-left:auto;white-space:nowrap}\n#jake-review #jk-seek{width:100%}\n", mount(shadow){

return (()=>{
'use strict';
const root=shadow.getElementById('jake-review'), canvas=root.querySelector('.jk-lightning'), ctx=canvas.getContext('2d'),name=root.querySelector('.jk-name'),play=root.querySelector('#jk-play'),replay=root.querySelector('#jk-replay'),seek=root.querySelector('#jk-seek'),time=root.querySelector('#jk-time');
const W=800,H=500,CX=400,CY=250,D=6800,S=2,STRIKE=3000;
ctx.setTransform(S,0,0,S,0,0);
const clamp=x=>Math.max(0,Math.min(1,x)),smooth=(a,b,x)=>{let u=clamp((x-a)/(b-a));return u*u*(3-2*u);};
function rng(seed){return()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296;}
const rand=rng(630177);
function points(x1,y1,x2,y2,jitter,seed,n=20){
 const r=rng(seed),p=[[x1,y1]],dx=x2-x1,dy=y2-y1,l=Math.hypot(dx,dy)||1,nx=-dy/l,ny=dx/l;
 for(let i=1;i<n;i++){let f=i/n,j=(r()-.5)*2*jitter*Math.sin(Math.PI*f),a=(r()-.5)*.38/n;p.push([x1+dx*(f+a)+nx*j,y1+dy*(f+a)+ny*j]);}p.push([x2,y2]);return p;
}
function trace(p,stroke,width,opacity,progress=1){
 if(opacity<=0||progress<=0)return;
 ctx.globalAlpha=opacity;ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.lineJoin='miter';ctx.miterLimit=2.6;ctx.lineCap='butt';
 ctx.beginPath();ctx.moveTo(p[0][0],p[0][1]);let q=progress*(p.length-1),end=Math.floor(q);
 for(let i=1;i<=end;i++)ctx.lineTo(...p[i]);
 if(end<p.length-1&&q>end){const a=p[end],b=p[end+1],f=q-end;ctx.lineTo(a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f);}
 ctx.stroke();
}
function bolt(p,w,a,u=1,hot=false){
 if(a<=0)return;
 ctx.shadowColor='#167bff';ctx.shadowBlur=hot?24:12;
 trace(p,'#1552ff',w*3.2,a*.12,u);
 trace(p,'#237cff',w*1.9,a*.27,u);
 trace(p,'#4eabff',w*.95,a*.83,u);
 ctx.shadowColor='#80d9ff';ctx.shadowBlur=hot?12:5;
 trace(p,hot?'#eefbff':'#b8e8ff',Math.max(.6,w*.45),a*.96,u);ctx.shadowBlur=0;
 ctx.globalAlpha=1;
}
function makeBolt(from,to,seed,width,jitter=43){
 let p=points(...from,...to,jitter,seed,Math.round(10+Math.hypot(to[0]-from[0],to[1]-from[1])/30)),r=rng(seed+713);
 let branches=[];
 for(let i=2;i<p.length-2;i+=3){
  let a=p[i],v=(i%2===0?-1:1),ang=Math.atan2(to[1]-from[1],to[0]-from[0])+v*(.6+r()*1.0),l=28+r()*105;
  let b=[a[0]+Math.cos(ang)*l,a[1]+Math.sin(ang)*l],branch=points(...a,...b,14+r()*15,seed*19+i,6+Math.floor(r()*4));
  branches.push({p:branch,w:Math.max(.7,width*(.14+r()*.13)),start:i/(p.length-1)});
  if(r()>.5){let c=branch[Math.floor(branch.length*.55)],d=[c[0]+(r()-.5)*90,c[1]+(r()-.5)*85];branches.push({p:points(...c,...d,12,seed+i*71,5),w:Math.max(.35,width*.08),start:(i+.3)/(p.length-1)});}
 }
 return {p,width,branches};
}
function drawBolt(b,alpha,draw=1,hot=false){bolt(b.p,b.width,alpha,draw,hot);for(const k of b.branches){let u=clamp((draw-k.start)*2.5);if(u>0)bolt(k.p,k.w,alpha*.66,u,false);}}
const events=[
 [300,1240,[-50,88],[275,160],11,2.1],
 [750,1600,[848,28],[510,141],21,3.4],
 [1240,2060,[47,533],[223,300],62,2.8],
 [1510,2190,[610,-36],[509,199],92,4.2],
 [1780,2530,[845,405],[494,282],146,2.8],
 [1950,2740,[-24,257],[332,218],281,3.1],
 [2190,2870,[96,-37],[237,178],347,4.0],
 [2310,2950,[700,525],[489,301],510,4.9],
 [2530,2990,[808,153],[560,193],682,2.9],
 [2660,3030,[19,36],[303,173],710,3.0],
 [1080,1510,[820,466],[669,335],761,1.7],
 [1480,1920,[-40,378],[118,245],781,2.1],
 [1830,2290,[390,-30],[277,98],697,1.9],
 [2040,2680,[600,520],[558,320],951,2.6],
 [2500,2960,[824,470],[611,341],976,2.3]
].map(([start,end,a,b,seed,w])=>({start,end,b:makeBolt(a,b,seed,w,34),phase:rand()*6.3}));
const main=[
 makeBolt([387,-70],[400,250],5452,29,45),
 makeBolt([419,-70],[400,250],8902,25,36),
 makeBolt([368,-42],[400,250],1982,22,55)
];
const impact=[
 makeBolt([400,250],[-48,205],801,6.5,20),
 makeBolt([400,250],[836,285],802,7.0,24),
 makeBolt([400,250],[96,518],804,5.0,22),
 makeBolt([400,250],[680,-27],805,4.1,29),
 makeBolt([400,250],[773,440],806,4.0,19),
 makeBolt([400,250],[60,26],807,4.4,26),
 makeBolt([400,250],[480,532],813,3.1,15)
];
const after=[
 {start:3690,end:4440,b:makeBolt([-40,118],[240,111],3311,3.1,26)},
 {start:3920,end:4910,b:makeBolt([849,342],[605,269],4085,3.5,31)},
 {start:4370,end:5050,b:makeBolt([25,510],[155,343],7241,2.3,23)},
 {start:4690,end:5450,b:makeBolt([640,-15],[711,134],9312,2.7,21)},
 {start:5100,end:5820,b:makeBolt([-20,48],[180,122],7223,2.0,20)},
 {start:5760,end:6510,b:makeBolt([824,91],[661,132],7248,2.2,23)}
];
const particles=Array.from({length:52},(_,i)=>{let a=rand()*Math.PI*2;return {x:rand()*W,y:rand()*H,a,s:45+rand()*300,w:.7+rand()*1.3,phase:rand()*6.3,bright:i%5===0};});
function radial(x,y,r,stops){let g=ctx.createRadialGradient(x,y,0,x,y,r);for(const [a,c] of stops)g.addColorStop(a,c);return g;}
function haze(x,y,r,alpha){ctx.globalAlpha=alpha;ctx.fillStyle=radial(x,y,r,[[0,'#98d9ff'],[.13,'#3593ffbb'],[.45,'#1754ab44'],[1,'#10478200']]);ctx.fillRect(x-r,y-r,r*2,r*2);ctx.globalAlpha=1;}
function flash(a,c='#e7f6ff'){if(a<=0)return;ctx.globalAlpha=clamp(a);ctx.fillStyle=c;ctx.fillRect(0,0,W,H);ctx.globalAlpha=1;}
function crackAlpha(ms,e){
 if(ms<e.start||ms>e.end)return 0;
 const t=ms-e.start;const rise=smooth(0,65,t),fall=1-smooth(e.end-e.start-180,e.end-e.start,t);
 let flick=.44+.56*Math.abs(Math.sin(t*.038+(e.phase||0)));return rise*fall*flick;
}
function render(ms){
 let t=Math.max(0,Math.min(D,ms)),sec=t/1000;
 const rev=smooth(40,500,t)*(1-smooth(2810,3010,t)),reveal=smooth(3440,4010,t);
 ctx.globalAlpha=1;ctx.fillStyle=radial(400,232,560,[[0,'#172b4e'],[.35,'#0a1c37'],[.68,'#050d1c'],[1,'#02040b']]);ctx.fillRect(0,0,W,H);
 // A moving field of tiny sparks, never arranged on a circle or orbit.
 for(let i=0;i<particles.length;i++){let d=particles[i],x=(d.x+Math.sin(sec*2.0+d.phase)*14+W)%W,y=(d.y+Math.cos(sec*1.5+d.phase)*11+H)%H;
  ctx.globalAlpha=(.075+.12*Math.abs(Math.sin(sec*2.6+d.phase)))*(t<STRIKE?1:.55);ctx.fillStyle=d.bright?'#b7e3ff':'#5699ec';ctx.fillRect(x,y,d.w*.8,d.w*.8);}
 ctx.globalAlpha=1;
 for(const e of events){let a=crackAlpha(t,e);if(a>0){drawBolt(e.b,a,smooth(e.start,e.start+170,t));let p=e.b.p[Math.floor(e.b.p.length*.4)];haze(p[0],p[1],100,a*.075);}}
 // A slight blue charge building immediately overhead, not a circular targeting ornament.
 if(t>2450&&t<STRIKE){haze(CX,35,200,.21*smooth(2450,STRIKE,t));}
 if(rev>0){
  ctx.globalAlpha=rev;ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='700 43px system-ui,"Malgun Gothic","Noto Sans KR",sans-serif';ctx.shadowColor='#4a9bff';ctx.shadowBlur=16;ctx.fillStyle='#f0f8ff';ctx.fillText('어이, 많이 기다렸나?',CX,CY,720);ctx.shadowBlur=0;ctx.globalAlpha=1;
 }
 // One dominant strike begins above the screen and lands at the exact screen center.
 if(t>=STRIKE&&t<=3680){
  const s=t-STRIKE,travel=smooth(0,105,s),decay=1-smooth(170,680,s);
  const flick=s<125?1:s<260?.92+.08*Math.sin(s*.10):.3+.7*Math.abs(Math.sin(s*.029));
  const a=decay*flick;
  const b=main[Math.min(2,Math.floor(s/83)%3)];drawBolt(b,a,travel,true);
  if(s>=90){
   const impactAlpha=(1-smooth(160,680,s))*smooth(90,145,s);
   haze(CX,CY,240,impactAlpha*.76);
   for(let j=0;j<impact.length;j++){const k=impact[j],u=smooth(100+j*10,240+j*13,s);drawBolt(k,impactAlpha*(1-j*.045),u,true);}
   for(let i=0;i<particles.length;i++){let d=particles[i],u=clamp((s-105)/570),r=d.s*u,dx=Math.cos(d.a),dy=Math.sin(d.a),x=CX+dx*r,y=CY+dy*r*.77,len=(4+d.s*.05)*(1-u);
    ctx.globalAlpha=(1-u)*impactAlpha*.85;ctx.strokeStyle=d.bright?'#f8ffff':'#75baff';ctx.lineWidth=d.w;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x-dx*len,y-dy*len);ctx.stroke();}
   ctx.globalAlpha=1;
  }
  const surge=smooth(62,112,s)*(1-smooth(133,300,s));flash(surge*.84);
 }
 // Residual arcs are deliberately asymmetric, separate and irregular.
 for(const e of after){const z=crackAlpha(t,{...e,phase:.6});if(z>0)drawBolt(e.b,z*.55,smooth(e.start,e.start+130,t));}
 if(reveal>0){ctx.globalAlpha=reveal*.45;ctx.fillStyle=radial(CX,CY,275,[[0,'#060c1ceb'],[.45,'#101c33a5'],[1,'#05091300']]);ctx.fillRect(0,0,W,H);ctx.globalAlpha=1;}
 name.style.opacity=String(reveal);name.style.transform='translateY(-50%) scale('+(1.075-.075*reveal)+')';
 seek.value=String(t);time.textContent=(t/1000).toFixed(1)+' / 6.8초';
}
let playing=false,elapsed=0,startAt=0,raf=0,lastFrame=-1;
function stop(){playing=false;cancelAnimationFrame(raf);play.textContent='연출 재생';}
function frame(now){if(!playing)return;elapsed=Math.min(D,now-startAt);if(now-lastFrame>=1000/30||elapsed>=D){render(elapsed);lastFrame=now;}if(elapsed<D&&root.isConnected)raf=requestAnimationFrame(frame);else stop();}
function start(reset){if(reset||elapsed>=D)elapsed=0;if(playing)cancelAnimationFrame(raf);playing=true;startAt=performance.now()-elapsed;lastFrame=-1;play.textContent='일시정지';raf=requestAnimationFrame(frame);}
play.addEventListener('click',()=>playing?stop():start(false));replay.addEventListener('click',()=>start(true));seek.addEventListener('input',()=>{stop();elapsed=Number(seek.value);render(elapsed);});
render(1100);elapsed=0;seek.value='0';time.textContent='0.0 / 6.8초';
return {render, dispose(){stop();}};
})();

  }},
  "six-wings": {duration:6500, rootId:"yubin-six-wings", html:"<div id=\"yubin-six-wings\">\n <div class=\"ys-stage\" aria-label=\"나유빈 육익 각성 연출\">\n  <canvas width=\"1600\" height=\"1000\" aria-hidden=\"true\"></canvas>\n  <div class=\"ys-quote\" aria-hidden=\"true\"><span>시끄럽군요.</span><span>조용하게 만들어 드리죠.</span></div>\n  <div class=\"ys-title\" aria-hidden=\"true\">\n   <div class=\"ys-grade\">ULTIMATE RARE</div>\n   <div class=\"ys-name\">나유빈</div>\n   <div class=\"ys-line\"></div>\n   <div class=\"ys-form\">육익</div>\n   <div class=\"ys-eng\">SIX WINGS</div>\n  </div>\n </div>\n <div class=\"viz-row ys-controls\">\n  <button type=\"button\" class=\"btn btn-primary ys-play\">연출 재생</button>\n  <button type=\"button\" class=\"btn ys-restart\">다시 재생</button>\n  <output class=\"text-small tabular-nums ys-time\">0.0 / 6.5초</output>\n </div>\n <input type=\"range\" class=\"form-range ys-seek\" min=\"0\" max=\"6500\" step=\"10\" value=\"0\" aria-label=\"연출 재생 위치\">\n</div>", css:"\n#yubin-six-wings .ys-stage{width:100%;aspect-ratio:8/5;position:relative;overflow:hidden;isolation:isolate;container-type:inline-size;background:#090406;color:#fff8ef}\n#yubin-six-wings canvas{position:absolute;inset:0;width:100%;height:100%;display:block}\n#yubin-six-wings .ys-quote,#yubin-six-wings .ys-title{position:absolute;text-align:center;left:4%;right:4%;top:50%;transform:translateY(-50%);pointer-events:none;font-family:system-ui,\"Malgun Gothic\",\"Noto Sans KR\",sans-serif}\n#yubin-six-wings .ys-quote{font-size:clamp(17px,4.55cqw,39px);font-weight:700;line-height:1.65;text-shadow:0 0 13px #bc2818,0 3px 9px #000;opacity:0}\n#yubin-six-wings .ys-quote span{display:block}\n#yubin-six-wings .ys-title{opacity:0;text-shadow:0 2px 9px #090100,0 0 15px #6d170a}\n#yubin-six-wings .ys-grade{font-size:clamp(8px,1.6cqw,16px);letter-spacing:.46em;padding-left:.46em;color:#ffb985}\n#yubin-six-wings .ys-name{font-size:clamp(27px,7.1cqw,74px);font-weight:850;line-height:1.16;letter-spacing:.16em;padding-left:.16em;margin:1.5cqw 0 1.2cqw}\n#yubin-six-wings .ys-line{width:49%;height:1px;margin:0 auto 1.4cqw;background:linear-gradient(90deg,transparent,#ad331a,#ffc28a,#ad331a,transparent);box-shadow:0 0 5px #e14c2b}\n#yubin-six-wings .ys-form{font-size:clamp(17px,4.35cqw,46px);font-weight:750;letter-spacing:.28em;padding-left:.28em;line-height:1.1}\n#yubin-six-wings .ys-eng{font-size:clamp(8px,1.5cqw,15px);margin-top:1.8cqw;letter-spacing:.44em;padding-left:.44em;color:#ffb47f}\n#yubin-six-wings .ys-controls{margin:12px 0 6px}\n#yubin-six-wings .ys-time{margin-left:auto;white-space:nowrap}\n#yubin-six-wings .ys-seek{width:100%}\n", mount(shadow){

return (()=>{
'use strict';
const root=shadow.getElementById('yubin-six-wings'),cv=root.querySelector('canvas'),g=cv.getContext('2d'),quote=root.querySelector('.ys-quote'),q2=quote.children[1],title=root.querySelector('.ys-title'),btn=root.querySelector('.ys-play'),again=root.querySelector('.ys-restart'),seek=root.querySelector('.ys-seek'),time=root.querySelector('.ys-time');
const W=800,H=500,X=400,Y=250,D=6500,pi=Math.PI;
const clamp=x=>Math.max(0,Math.min(1,x)),mix=(a,b,t)=>a+(b-a)*t;
function smooth(a,b,t){let p=clamp((t-a)/(b-a));return p*p*(3-2*p)}
function grad(x,y,r,stops){const v=g.createRadialGradient(x,y,0,x,y,r);for(const [p,c] of stops)v.addColorStop(p,c);return v}
function linear(x1,y1,x2,y2,stops){const v=g.createLinearGradient(x1,y1,x2,y2);for(const [p,c] of stops)v.addColorStop(p,c);return v}
function polygon(points,fill,stroke,width=1){g.beginPath();g.moveTo(...points[0]);for(let i=1;i<points.length;i++)g.lineTo(...points[i]);g.closePath();if(fill){g.fillStyle=fill;g.fill()}if(stroke){g.strokeStyle=stroke;g.lineWidth=width;g.stroke()}}
function alpha(a,fn){if(a<=0)return;g.save();g.globalAlpha*=clamp(a);fn();g.restore()}
function feather(L,B){
 // Angular, slender, dark feather. A single inset diamond, short straight
 // shoulder, narrowed waist and a modest second flare form its silhouette.
 const upper=[[0,0],[.18,-.49],[.30,-.96],[.36,-1],[.42,-1],[.51,-.66],[.59,-.56],[.64,-.56],[.72,-.76],[.79,-.75],[1,0]];
 const contour=upper.concat(upper.slice(1,-1).reverse().map(([x,y])=>[x,-y])).map(([x,y])=>[x*L,y*B]);
 const edge=linear(0,0,L,0,[[0,'#75201a'],[.26,'#ffb178'],[.49,'#f47136'],[.76,'#db421d'],[1,'#ffb978']]);
 const fill=linear(0,-B,L,B,[[0,'#20090a'],[.35,'#3c0e0b'],[.65,'#5c1c10'],[1,'#230909']]);
 g.shadowColor='#ed381b';g.shadowBlur=8;
 polygon(contour,fill,edge,1.4);
 g.shadowBlur=0;
 const diamond=[[.19*L,0],[.36*L,-.72*B],[.49*L,0],[.36*L,.72*B]];
 polygon(diamond,'#100607','#ffb579',1.5);
 // Glowing spine stays thin; the contour carries the shape, rather than fill.
 g.beginPath();g.moveTo(.52*L,0);g.lineTo(.96*L,0);g.strokeStyle='#be481e85';g.lineWidth=.9;g.stroke();
}
function render(t){
 g.setTransform(2,0,0,2,0,0);g.globalAlpha=1;g.shadowBlur=0;g.lineJoin='miter';
 g.fillStyle=grad(X,Y,465,[[0,'#3b100c'],[.53,'#1d0909'],[1,'#060306']]);g.fillRect(0,0,W,H);
 // Pillar travels downwards; only on impact does the short flash erase the quote.
 const strike=smooth(2550,2780,t)*(1-smooth(2980,3350,t));
 if(strike>0){
   const height=H*smooth(2550,2765,t);
   let width=mix(11,104,smooth(2735,2880,t));
   alpha(strike,()=>{
     g.fillStyle=linear(X-width*1.35,0,X+width*1.35,0,[[0,'#a50a1000'],[.22,'#e91d1636'],[.39,'#ff3c1fda'],[.5,'#fff7d2'],[.61,'#ff3c1fda'],[.78,'#e91d1636'],[1,'#a50a1000']]);
     g.fillRect(X-width*1.35,0,width*2.7,height);
     g.fillStyle='#fff1cd';g.fillRect(X-width*.12,0,width*.24,height)
   });
 }
 const impact=smooth(2770,2835,t)*(1-smooth(2880,3290,t));
 alpha(impact*.85,()=>{g.fillStyle=grad(X,Y,460,[[0,'#fff2d8'],[.3,'#ffad72'],[1,'#a81d1200']]);g.fillRect(0,0,W,H)});
 // All ten blades unfold as a single symmetrical silhouette, no particle load.
 const appear=smooth(3150,3530,t),spread=smooth(3170,3720,t);
 if(appear>0){
   const settle=mix(.10,1,spread)+.045*Math.sin(pi*clamp((t-3370)/650));
   alpha(appear,()=>{
    g.translate(X,Y);g.scale(settle,settle);
    const rays=[[-69,230,16.5],[-39,319,21],[-2,362,22],[36,314,21],[68,231,16.5]];
    for(const side of [-1,1]){
      g.save();g.scale(side,1);
      for(const [degree,L,B] of rays){g.save();g.rotate(degree*pi/180);feather(L,B);g.restore()}
      g.restore()
    }
   });
 }
 // Keep the name readable without hiding the outer blade silhouettes.
 const a=smooth(3510,4030,t);
 alpha(a*.94,()=>{
  const r=g.createRadialGradient(X,Y,26,X,Y,177);
  r.addColorStop(0,'#0a0204');r.addColorStop(.48,'#150509e8');r.addColorStop(.78,'#13050772');r.addColorStop(1,'#14050800');
  g.save();g.translate(X,Y);g.scale(1.03,1.12);g.translate(-X,-Y);g.fillStyle=r;g.fillRect(X-180,Y-180,360,360);g.restore()
 });
 const talk=smooth(100,420,t)*(1-smooth(2710,2820,t));
 quote.style.opacity=String(talk);q2.style.opacity=String(smooth(870,1260,t));title.style.opacity=String(a);title.style.transform='translateY(-50%) scale('+mix(1.075,1,a)+')';
 seek.value=String(t);time.textContent=(t/1000).toFixed(1)+' / 6.5초';
}
let pos=0,playing=false,origin=0,raf=0,prior=-999;
function stop(){playing=false;cancelAnimationFrame(raf);btn.textContent='연출 재생'}
function tick(now){if(!playing)return;pos=Math.min(D,now-origin);if(now-prior>32||pos===D){render(pos);prior=now}if(pos<D&&root.isConnected)raf=requestAnimationFrame(tick);else stop()}
function start(reset=false){if(reset||pos===D)pos=0;cancelAnimationFrame(raf);playing=true;origin=performance.now()-pos;prior=-999;btn.textContent='일시정지';raf=requestAnimationFrame(tick)}
btn.addEventListener('click',()=>playing?stop():start());again.addEventListener('click',()=>start(true));seek.addEventListener('input',()=>{stop();pos=Number(seek.value);render(pos)});
render(650);seek.value='0';time.textContent='0.0 / 6.5초';
return {render, dispose(){stop();}};
})();

  }},
  "altergressive": {duration:6200, rootId:"seoyun-altergressive", html:"<div id=\"seoyun-altergressive\">\n <div class=\"sa-stage\" aria-label=\"서윤 얼터그레시브 각성 연출\">\n  <canvas width=\"1600\" height=\"1000\" aria-hidden=\"true\"></canvas>\n  <div class=\"sa-quote\" aria-hidden=\"true\"><span>얼터그레시브 모드,</span><span>활성화</span></div>\n  <div class=\"sa-lock\" aria-hidden=\"true\">TARGET LOCKED</div>\n  <div class=\"sa-title\" aria-hidden=\"true\">\n   <div class=\"sa-grade\">ULTIMATE RARE</div>\n   <div class=\"sa-name\">서윤</div>\n   <div class=\"sa-line\"></div>\n   <div class=\"sa-form\">얼터그레시브</div>\n   <div class=\"sa-eng\">ALTERGRESSIVE</div>\n  </div>\n </div>\n <div class=\"viz-row sa-controls\">\n  <button class=\"btn btn-primary sa-play\" type=\"button\">연출 재생</button>\n  <button class=\"btn sa-restart\" type=\"button\">다시 재생</button>\n  <output class=\"text-small tabular-nums sa-time\">0.0 / 6.2초</output>\n </div>\n <input class=\"form-range sa-seek\" type=\"range\" min=\"0\" max=\"6200\" step=\"10\" value=\"0\" aria-label=\"연출 재생 위치\">\n</div>", css:"\n#seoyun-altergressive .sa-stage{position:relative;width:100%;aspect-ratio:8/5;overflow:hidden;isolation:isolate;container-type:inline-size;background:#08050e;color:#fff}\n#seoyun-altergressive canvas{position:absolute;inset:0;width:100%;height:100%;display:block}\n#seoyun-altergressive .sa-quote,#seoyun-altergressive .sa-title{position:absolute;left:4%;right:4%;top:50%;transform:translateY(-50%);font-family:system-ui,\"Malgun Gothic\",\"Noto Sans KR\",sans-serif;text-align:center;pointer-events:none;opacity:0}\n#seoyun-altergressive .sa-quote{font-size:clamp(17px,4.7cqw,39px);font-weight:750;line-height:1.6;color:#fff;text-shadow:0 0 12px #ac41eb,0 3px 8px #000}\n#seoyun-altergressive .sa-quote span{display:block}\n#seoyun-altergressive .sa-lock{position:absolute;top:87%;width:100%;text-align:center;opacity:0;font-family:system-ui,sans-serif;color:#ff76aa;text-shadow:0 0 10px #ff427e;letter-spacing:.35em;font-size:clamp(9px,1.55cqw,16px)}\n#seoyun-altergressive .sa-title{text-shadow:0 2px 9px #080310,0 0 20px #7a2dce}\n#seoyun-altergressive .sa-grade{font-size:clamp(8px,1.6cqw,16px);letter-spacing:.46em;padding-left:.46em;color:#d9b0ff}\n#seoyun-altergressive .sa-name{font-size:clamp(27px,7.1cqw,74px);font-weight:850;line-height:1.16;letter-spacing:.16em;padding-left:.16em;margin:1.5cqw 0 1.2cqw}\n#seoyun-altergressive .sa-line{width:49%;height:1px;margin:0 auto 1.4cqw;background:linear-gradient(90deg,transparent,#9752ea,#ead6ff,#9752ea,transparent);box-shadow:0 0 8px #a655ff}\n#seoyun-altergressive .sa-form{font-size:clamp(17px,4.35cqw,46px);font-weight:750;letter-spacing:.13em;padding-left:.13em;line-height:1.1}\n#seoyun-altergressive .sa-eng{font-size:clamp(8px,1.5cqw,15px);margin-top:1.8cqw;letter-spacing:.38em;padding-left:.38em;color:#d8a8ff}\n#seoyun-altergressive .sa-controls{margin:12px 0 6px}\n#seoyun-altergressive .sa-time{margin-left:auto;white-space:nowrap}\n#seoyun-altergressive .sa-seek{width:100%}\n", mount(shadow){

return (()=>{
'use strict';
const root=shadow.getElementById('seoyun-altergressive'),cv=root.querySelector('canvas'),g=cv.getContext('2d'),quote=root.querySelector('.sa-quote'),q2=quote.children[1],lock=root.querySelector('.sa-lock'),title=root.querySelector('.sa-title'),btn=root.querySelector('.sa-play'),again=root.querySelector('.sa-restart'),seek=root.querySelector('.sa-seek'),time=root.querySelector('.sa-time');
const W=800,H=500,X=400,Y=250,D=6200,PI=Math.PI,TAU=2*PI;
const clamp=x=>Math.max(0,Math.min(1,x)),mix=(a,b,t)=>a+(b-a)*t;
function sm(a,b,t){let p=clamp((t-a)/(b-a));return p*p*(3-2*p)}
function alpha(a,fn){if(a<=0)return;g.save();g.globalAlpha*=clamp(a);fn();g.restore()}
function linear(x1,y1,x2,y2,stops){let s=g.createLinearGradient(x1,y1,x2,y2);for(const [p,c] of stops)s.addColorStop(p,c);return s}
function rad(x,y,r,stops){let s=g.createRadialGradient(x,y,0,x,y,r);for(const [p,c] of stops)s.addColorStop(p,c);return s}
function path(p,col,w=1){g.beginPath();g.moveTo(...p[0]);for(let i=1;i<p.length;i++)g.lineTo(...p[i]);g.lineWidth=w;g.strokeStyle=col;g.stroke()}
function poly(p,c,stroke,w=1){g.beginPath();g.moveTo(...p[0]);for(let i=1;i<p.length;i++)g.lineTo(...p[i]);g.closePath();if(c){g.fillStyle=c;g.fill()}if(stroke){g.lineWidth=w;g.strokeStyle=stroke;g.stroke()}}
function arc(r,a,b,col,w){g.beginPath();g.arc(0,0,r,a,b);g.lineWidth=w;g.strokeStyle=col;g.stroke()}
function circle(x,y,r,fill){g.beginPath();g.arc(x,y,r,0,TAU);g.fillStyle=fill;g.fill()}
function ring(t){
 const f=sm(650,1300,t)*(1-sm(2730,2970,t));if(f<=0)return;
 const acquired=sm(1150,2380,t),scale=mix(1.48,1,acquired),rot=mix(-.40,0,acquired);
 alpha(f,()=>{
  g.translate(X,Y);g.scale(scale,scale);g.rotate(rot);
  const col=t<2360?'#d694ff':'#ff6f9b';
  g.shadowColor=col;g.shadowBlur=9;g.setLineDash([22,8,3,8]);arc(151,0,TAU,col,1.35);g.setLineDash([]);g.shadowBlur=0;
  for(let i=0;i<4;i++){
   g.save();g.rotate(i*PI/2);
   arc(126,-.62,.62,col,2.6);arc(173,-.24,.24,'#894cd6',1);
   path([[177,0],[156,0]],col,1.4);
   for(let n=-3;n<=3;n++){g.save();g.rotate(n*.083);path([[151,0],[n===0?164:157,0]],'#bc83e7',n===0?1.6:.7);g.restore()}
   g.restore()
  }
  let b=mix(105,73,sm(1100,2400,t));
  for(let i=0;i<4;i++){g.save();g.rotate(i*PI/2);path([[b,b-28],[b,b],[b-28,b]],col,2.5);g.restore()}
  // A narrow scanner travels through the locking area and turns off on lock.
  alpha((1-sm(2130,2400,t))*.65,()=>{
   const y=mix(-109,109,sm(1100,2200,t));g.fillStyle=linear(0,y-22,0,y+3,[[0,'#974cff00'],[1,'#c857ef24']]);g.fillRect(-106,y-22,212,25);path([[-106,y],[106,y]],'#dc9afe',1.1)
  })
 })
}
const shots=[
 {t:2880,a:[-38,64],b:[850,382],w:14,c:'#b061ff'},
 {t:3070,a:[841,32],b:[-35,375],w:19,c:'#f05ba8'},
 {t:3260,a:[-40,430],b:[850,94],w:25,c:'#af5bff'},
 {t:3470,a:[860,250],b:[-60,250],w:47,c:'#b881ff'}
];
function shoot(s,t){
 const u=t-s.t;if(u<0||u>585)return;let head=sm(0,s.w>40?125:105,u),tail=sm(s.w>40?165:100,530,u);if(head<=tail)return;
 const [x0,y0]=s.a,[x1,y1]=s.b,dx=x1-x0,dy=y1-y0,L=Math.hypot(dx,dy),nx=-dy/L,ny=dx/L,ax=mix(x0,x1,tail),ay=mix(y0,y1,tail),bx=mix(x0,x1,head),by=mix(y0,y1,head),fade=1-sm(270,585,u);
 alpha(fade,()=>{
  const w=s.w*(.75+.25*sm(0,75,u));
  const beam=[[ax+nx*w*.18,ay+ny*w*.18],[mix(ax,bx,.28)+nx*w,mix(ay,by,.28)+ny*w],[bx,by],[mix(ax,bx,.28)-nx*w,mix(ay,by,.28)-ny*w],[ax-nx*w*.18,ay-ny*w*.18]];
  g.shadowColor=s.c;g.shadowBlur=w*1.5;poly(beam,s.c);g.shadowBlur=0;
  const core=[[ax,ay],[mix(ax,bx,.30)+nx*w*.27,mix(ay,by,.3)+ny*w*.27],[bx,by],[mix(ax,bx,.30)-nx*w*.27,mix(ay,by,.30)-ny*w*.27]];
  poly(core,'#fff4ff');
  // Parallel thin ion traces lag and dissipate independently.
  for(let j=0;j<4;j++){let d=(j%2?1:-1)*(w*1.35+11*Math.floor(j/2)),p=clamp(head-.07-.045*j);alpha((1-sm(250,560,u))*.54,()=>path([[mix(x0,x1,tail)+nx*d,mix(y0,y1,tail)+ny*d],[mix(x0,x1,p)+nx*d,mix(y0,y1,p)+ny*d]],s.c,1.15))}
 })
}
function emblem(t){
 const a=sm(3740,4320,t);if(a<=0)return;
 alpha(a,()=>{g.translate(X,Y);g.scale(mix(.88,1,a),mix(.88,1,a));
  for(const side of [-1,1]){
   g.save();g.scale(side,1);
   g.shadowColor='#b95bff';g.shadowBlur=7;
   path([[100,-148],[195,-148],[312,-36],[312,36],[195,148],[100,148]],'#9862d9',1.7);
   path([[132,-118],[183,-118],[274,-31]],'#dfadff',4);
   path([[132,118],[183,118],[274,31]],'#dfadff',4);
   g.shadowBlur=0;
   path([[230,-137],[344,-24]],'#b774d9',1.25);path([[230,137],[344,24]],'#b774d9',1.25);
   path([[303,-22],[303,22]],'#c99aff',2);
   for(let i=0;i<5;i++){let x=205+i*12,y=-135+i*11;path([[x,y],[x+9,y-9]],'#8e61be',1)}
   g.restore()
  }
  for(const y of [-183,183]){poly([[0,y-11],[11,y],[0,y+11],[-11,y]],'#583294','#d3a5ff',1.25);path([[-51,y],[ -22,y]],'#a66be0',1);path([[22,y],[51,y]],'#a66be0',1)}
 })
}
function render(t){
 g.setTransform(2,0,0,2,0,0);g.globalAlpha=1;g.shadowBlur=0;g.lineJoin='round';g.setLineDash([]);
 const fade=sm(3450,3920,t);
 g.fillStyle=rad(X,Y,505,[[0,'#251138'],[.60,'#190d29'],[1,'#05040b']]);g.fillRect(0,0,W,H);
 // Low-contrast tactical grid recedes before the final emblem.
 alpha((1-fade*.70)*.44,()=>{g.strokeStyle='#9e65d32f';g.lineWidth=.8;g.beginPath();for(let x=0;x<=W;x+=32){g.moveTo(x,0);g.lineTo(x,H)}for(let y=0;y<=H;y+=32){g.moveTo(0,y);g.lineTo(W,y)}g.stroke()});
 g.fillStyle=rad(X,Y,485,[[0,'#06030c00'],[.55,'#06030c00'],[1,'#06030cce']]);g.fillRect(0,0,W,H);
 ring(t);
 for(const shot of shots)shoot(shot,t);
 const f=sm(3520,3640,t)*(1-sm(3690,4020,t));
 alpha(f*.83,()=>{g.fillStyle=rad(X,Y,500,[[0,'#fffaff'],[.29,'#e5c3ff'],[1,'#814bdf00']]);g.fillRect(0,0,W,H)});
 emblem(t);
 const q=sm(80,410,t)*(1-sm(2690,2900,t));quote.style.opacity=String(q);q2.style.opacity=String(sm(1160,1450,t));
 lock.style.opacity=String(sm(2320,2440,t)*(1-sm(2710,2850,t)));
 const a=sm(3870,4350,t);title.style.opacity=String(a);title.style.transform='translateY(-50%) scale('+mix(1.075,1,a)+')';
 seek.value=String(t);time.textContent=(t/1000).toFixed(1)+' / 6.2초';
}
let pos=0,playing=false,origin=0,raf=0,prior=-999;
function stop(){playing=false;cancelAnimationFrame(raf);btn.textContent='연출 재생'}
function tick(now){if(!playing)return;pos=Math.min(D,now-origin);if(now-prior>32||pos===D){render(pos);prior=now}if(pos<D&&root.isConnected)raf=requestAnimationFrame(tick);else stop()}
function start(reset=false){if(reset||pos===D)pos=0;cancelAnimationFrame(raf);playing=true;origin=performance.now()-pos;prior=-999;btn.textContent='일시정지';raf=requestAnimationFrame(tick)}
btn.addEventListener('click',()=>playing?stop():start());again.addEventListener('click',()=>start(true));seek.addEventListener('input',()=>{stop();pos=Number(seek.value);render(pos)});
render(650);seek.value='0';time.textContent='0.0 / 6.2초';
return {render, dispose(){stop();}};
})();

  }},
  "minerva": {duration:6300, rootId:"karin-minerva", html:"<div id=\"karin-minerva\">\n <div class=\"km-stage\" aria-label=\"카린 웡 미네르바 각성 연출\">\n  <canvas width=\"1600\" height=\"1000\" aria-hidden=\"true\"></canvas>\n  <div class=\"km-quote\" aria-hidden=\"true\"><span>전술 무장 시스템 전개.</span><span>아이기스 온라인!</span></div>\n  <div class=\"km-title\" aria-hidden=\"true\">\n   <div class=\"km-grade\">ULTIMATE RARE</div>\n   <div class=\"km-name\">카린 웡</div>\n   <div class=\"km-line\"></div>\n   <div class=\"km-form\">미네르바</div>\n   <div class=\"km-eng\">MINERVA</div>\n  </div>\n </div>\n <div class=\"viz-row km-controls\">\n  <button class=\"btn btn-primary km-play\" type=\"button\">연출 재생</button>\n  <button class=\"btn km-restart\" type=\"button\">다시 재생</button>\n  <output class=\"text-small tabular-nums km-time\">0.0 / 6.3초</output>\n </div>\n <input class=\"form-range km-seek\" type=\"range\" min=\"0\" max=\"6300\" step=\"10\" value=\"0\" aria-label=\"연출 재생 위치\">\n</div>", css:"\n#karin-minerva .km-stage{position:relative;width:100%;aspect-ratio:8/5;overflow:hidden;isolation:isolate;container-type:inline-size;background:#080e15;color:#fff}\n#karin-minerva canvas{position:absolute;inset:0;width:100%;height:100%;display:block}\n#karin-minerva .km-quote,#karin-minerva .km-title{position:absolute;left:4%;right:4%;transform:translateY(-50%);font-family:system-ui,\"Malgun Gothic\",\"Noto Sans KR\",sans-serif;text-align:center;pointer-events:none;opacity:0}\n#karin-minerva .km-quote{top:28%;font-size:clamp(16px,4.4cqw,39px);font-weight:750;line-height:1.65;text-shadow:0 0 13px #5888ad,0 3px 9px #000}\n#karin-minerva .km-quote span{display:block}\n#karin-minerva .km-title{top:50%;text-shadow:0 2px 9px #02060e,0 0 18px #356494}\n#karin-minerva .km-grade{font-size:clamp(8px,1.6cqw,16px);letter-spacing:.46em;padding-left:.46em;color:#b9dcff}\n#karin-minerva .km-name{font-size:clamp(27px,7.1cqw,74px);font-weight:850;line-height:1.16;letter-spacing:.15em;padding-left:.15em;margin:1.5cqw 0 1.2cqw}\n#karin-minerva .km-line{width:49%;height:1px;margin:0 auto 1.4cqw;background:linear-gradient(90deg,transparent,#5b91bc,#effaff,#5b91bc,transparent);box-shadow:0 0 8px #50acff}\n#karin-minerva .km-form{font-size:clamp(17px,4.35cqw,46px);font-weight:750;letter-spacing:.22em;padding-left:.22em;line-height:1.1}\n#karin-minerva .km-eng{font-size:clamp(8px,1.5cqw,15px);margin-top:1.8cqw;letter-spacing:.44em;padding-left:.44em;color:#a7d3f8}\n#karin-minerva .km-controls{margin:12px 0 6px}\n#karin-minerva .km-time{margin-left:auto;white-space:nowrap}\n#karin-minerva .km-seek{width:100%}\n", mount(shadow){

return (()=>{
'use strict';
const root=shadow.getElementById('karin-minerva'),cv=root.querySelector('canvas'),g=cv.getContext('2d'),quote=root.querySelector('.km-quote'),q2=quote.children[1],title=root.querySelector('.km-title'),btn=root.querySelector('.km-play'),again=root.querySelector('.km-restart'),seek=root.querySelector('.km-seek'),time=root.querySelector('.km-time');
const W=800,H=500,X=400,Y=250,D=6300,PI=Math.PI,TAU=2*PI;
const clamp=x=>Math.max(0,Math.min(1,x)),mix=(a,b,t)=>a+(b-a)*t;
function sm(a,b,t){let p=clamp((t-a)/(b-a));return p*p*(3-2*p)}
function alpha(a,fn){if(a<=0)return;g.save();g.globalAlpha*=clamp(a);fn();g.restore()}
function linear(x1,y1,x2,y2,s){let q=g.createLinearGradient(x1,y1,x2,y2);for(let [p,c] of s)q.addColorStop(p,c);return q}
function radial(x,y,r,s){let q=g.createRadialGradient(x,y,0,x,y,r);for(let [p,c] of s)q.addColorStop(p,c);return q}
function path(p,c,w=1){g.beginPath();g.moveTo(...p[0]);for(let i=1;i<p.length;i++)g.lineTo(...p[i]);g.strokeStyle=c;g.lineWidth=w;g.stroke()}
function poly(p,c,stroke,w=1){g.beginPath();g.moveTo(...p[0]);for(let i=1;i<p.length;i++)g.lineTo(...p[i]);g.closePath();if(c){g.fillStyle=c;g.fill()}if(stroke){g.lineWidth=w;g.strokeStyle=stroke;g.stroke()}}
function ell(x,y,rx,ry,fill,stroke,w=1){g.beginPath();g.ellipse(x,y,rx,ry,0,0,TAU);if(fill){g.fillStyle=fill;g.fill()}if(stroke){g.strokeStyle=stroke;g.lineWidth=w;g.stroke()}}
function rand(seed){return ((Math.imul(seed,1664525)+1013904223)>>>0)/4294967296}
const units=[
 {x:86,y:402,angle:-.15,scale:.89,t:1020},
 {x:208,y:415,angle:.05,scale:1.02,t:1165},
 {x:332,y:395,angle:-.06,scale:.92,t:1310},
 {x:464,y:414,angle:.10,scale:1.04,t:1455},
 {x:698,y:390,angle:-.12,scale:.94,t:1600}
];
// The origin of each device is its pointed base. Ground geometry and dust
// use the same world-space origin, never the moving sprite center.
function device(x,y,a,k,sink=0){
 g.save();g.translate(x,y);g.rotate(a);g.scale(k,k);g.translate(0,sink);
 let metal=linear(-29,0,29,0,[[0,'#242b32'],[.24,'#56616d'],[.51,'#b3b8b9'],[.66,'#727b83'],[1,'#272f38']]);
 poly([[-10,-143],[11,-143],[23,-129],[30,-101],[29,-40],[23,-15],[11,-7],[0,0],[-11,-7],[-23,-15],[-29,-40],[-30,-101],[-23,-129]],metal,'#bac4c8',1.15);
 poly([[-19,-125],[19,-125],[23,-104],[19,-51],[-19,-51],[-23,-104]],'#3b4144','#a7acaa',1.05);
 let gold=linear(-17,0,17,0,[[0,'#66523e'],[.24,'#a48a5a'],[.55,'#e4cf99'],[.76,'#9b8051'],[1,'#5d4934']]);
 poly([[-10,-117],[10,-117],[16,-102],[12,-56],[-12,-56],[-16,-102]],gold,'#dccba3',1.2);
 poly([[-7,-111],[7,-111],[8,-70],[-8,-70]],'#bfab7e','#f0dfba',.65);
 poly([[-29,-84],[-21,-68],[-18,-43],[-28,-34],[-33,-46],[-33,-78]],'#505760','#919da4',.8);
 poly([[29,-84],[21,-68],[18,-43],[28,-34],[33,-46],[33,-78]],'#505760','#919da4',.8);
 poly([[-22,-38],[-9,-42],[9,-42],[22,-38],[29,-26],[18,-15],[-18,-15],[-29,-26]],'#313941','#727f86',1);
 poly([[-13,-13],[13,-13],[0,1]],'#8e9495','#c0c3bc',.7);
 path([[-16,-137],[-4,-140],[12,-139]],'#f1eedc',1.25);path([[-17,-54],[17,-54]],'#c9b68d',.85);
 g.restore();
}
function ground(u,age,front=false){
 if(age<0)return;const {x,y,scale:k}=u;
 const s=sm(0,95,age),fade=1-sm(2700,3160,age+u.t+160);
 alpha(s*fade,()=>{
  g.save();g.translate(x,y);g.scale(k,k);
  if(!front){
   ell(0,4,45,9,'#02050780');
   poly([[-48,5],[-34,-5],[-22,-1],[-16,-12],[-5,-4],[6,-8],[18,-3],[30,-8],[50,5],[32,10],[-29,10]],'#504b42','#847d6d',.8);
   path([[-41,6],[-62,11],[-78,9]],'#8c8072',.85);path([[42,6],[65,10],[78,7]],'#8c8072',.85);
  }else{
   // Foreground lips cover the tip so it reads as embedded in the dirt.
   poly([[-23,4],[-17,-4],[-11,0],[-4,-5],[1,1],[7,-3],[13,2],[22,-4],[29,5],[16,9],[-17,9]],'#615747','#968878',.85);
  }
  g.restore();
 });
 if(!front&&age<570){
  const p=clamp(age/570),z=1-p;
  alpha(z*.92,()=>{
   for(let j=0;j<16;j++){
    const i=j+1+Math.floor(u.x)*13,dir=j%2?-1:1,dx=dir*(13+rand(i*37)*49)*Math.sqrt(p),height=(19+rand(i*71)*56)*Math.sin(Math.PI*p),xx=x+dx*k,yy=y-height*k+8*p;
    const sz=(2+rand(i*31)*5)*k*(1-.52*p),v=rand(i*93);
    poly([[xx-sz,yy],[xx+sz*.5,yy-sz*(.45+v)],[xx+sz,yy+sz*.6],[xx-sz*.45,yy+sz*.9]],j%3?'#8b8070':'#c1b5a0');
   }
   ell(x,y+1,(16+47*p)*k,(3+5*p)*k,null,'#bcb09a75',1);
   // Small dust clouds, neutral brown-gray only.
   for(let j=0;j<5;j++){g.fillStyle=radial(x+(j-2)*(9+4*p),y-3-10*p,8+11*p,[[0,'#a39a8650'],[1,'#a39a8600']]);g.fillRect(x-65,y-36,130,55)}
  });
 }
}
function drawBeam(t){
 const u=t-2640;if(u<0||u>1020)return;
 const fade=1-sm(560,1020,u);if(fade<=0)return;
 const ox=-23,oy=-36,center=.62,spread=mix(.14,.34,sm(0,205,u)),lo=center-spread,hi=center+spread;
 const reach=1240*sm(0,240,u);
 if(reach>1)alpha(fade,()=>{
  g.translate(ox,oy);
  // Continuous sector: completely opaque core, not separate rays.
  function sector(r,a,b){g.beginPath();g.moveTo(0,0);g.arc(0,0,r,a,b);g.closePath()}
  // Soft blue overflow outside the sector, with a contiguous luminous center.
  g.save();g.shadowColor='#6ecaff';g.shadowBlur=35;
  sector(reach,lo-.025,hi+.025);g.fillStyle='#72caff';g.fill();g.restore();
  sector(reach,lo,hi);g.save();g.clip();
  let fill;
  if(typeof g.createConicGradient==='function'){
   fill=g.createConicGradient(lo,0,0);
   const span=(hi-lo)/TAU;
   for(const [p,c] of [[0,'#a2deff'],[.12,'#ceeeff'],[.38,'#ecfaff'],[.52,'#ffffff'],[.72,'#edfaff'],[.9,'#c3e9ff'],[1,'#a9e0ff']])fill.addColorStop(p*span,c);
   fill.addColorStop(1,'#a2deff');
  }else{
   fill=radial(0,0,reach,[[0,'#ffffff'],[.5,'#f2fbff'],[1,'#b5e4ff']]);
  }
  g.fillStyle=fill;g.fillRect(-reach,-reach,reach*2,reach*2);
  // Fine high-energy streaks embedded IN the solid beam; no transparent gaps.
  for(let j=0;j<17;j++){
   const x=(j+.5)/17,ang=mix(lo,hi,x),span=(.003+(j%4)*.0018),from=reach*(.13+((j*9)%13)*.038),to=reach*(.78+((j*5)%7)*.03);
   const p=[ [Math.cos(ang-span)*from,Math.sin(ang-span)*from],[Math.cos(ang-span*.5)*to,Math.sin(ang-span*.5)*to],[Math.cos(ang+span)*to,Math.sin(ang+span)*to],[Math.cos(ang+span)*from,Math.sin(ang+span)*from] ];
   alpha(.35+(j%4)*.14,()=>poly(p,'#ffffff'));
  }
  g.fillStyle=radial(0,0,reach,[[0,'#ffffff'],[.20,'#ffffff60'],[.70,'#ffffff00'],[1,'#ffffff35']]);g.fillRect(-reach,-reach,reach*2,reach*2);
  g.restore();
 });
 const a=sm(255,430,u)*(1-sm(500,1020,u));
 alpha(a*.94,()=>{g.fillStyle=radial(X,Y,630,[[0,'#ffffff'],[.48,'#e8f7ff'],[1,'#9bdaff93']]);g.fillRect(0,0,W,H)});
}
function hud(t){
 const a=sm(3740,4310,t);if(a<=0)return;
 alpha(a,()=>{
  let x=mix(95,124,a),y=mix(112,131,a),w=800-2*x,h=500-2*y;
  g.setLineDash([6,6]);g.strokeStyle='#6babe4';g.lineWidth=1.3;g.strokeRect(x+15,y+15,w-30,h-30);g.setLineDash([]);
  for(const [xx,yy,sx,sy] of [[x,y,1,1],[800-x,y,-1,1],[x,500-y,1,-1],[800-x,500-y,-1,-1]]){
   g.shadowColor='#70c8ff';g.shadowBlur=6;path([[xx,yy+sy*23],[xx,yy],[xx+sx*36,yy]],'#9ad8ff',1.65);g.shadowBlur=0;
   path([[xx+sx*40,yy],[xx+sx*52,yy]],'#5d8fbd',1.3)
  }
  for(let i=-3;i<=3;i++){let xx=X+i*30;path([[xx,y-8],[xx,y-(i===0?20:12)]],'#7cb1dd',.75);path([[xx,500-y+8],[xx,500-y+(i===0?20:12)]],'#7cb1dd',.75)}
  path([[x-12,Y],[x-24,Y]],'#9bd9ff',1);path([[800-x+12,Y],[800-x+24,Y]],'#9bd9ff',1)
 });
}
function render(t){
 g.setTransform(2,0,0,2,0,0);g.globalAlpha=1;g.shadowBlur=0;g.lineJoin='round';g.setLineDash([]);
 g.fillStyle=radial(X,Y,503,[[0,'#263847'],[.49,'#17242e'],[1,'#050a11']]);g.fillRect(0,0,W,H);
 alpha((1-sm(2700,3150,t))*.45,()=>{g.fillStyle=linear(0,329,0,H,[[0,'#10161a00'],[1,'#0b1015']]);g.fillRect(0,329,W,H-329)});
 const visible=1-sm(2810,3170,t);
 alpha(visible,()=>{
  for(const u of units){
   const dt=t-u.t;if(dt<0)continue;
   let k=clamp(dt/175),impact=dt-175,dy=(1-k*k)*590,xx=u.x,yy=u.y-dy;
   if(impact>=0)ground(u,impact,false);
   if(impact<0){alpha(.58,()=>{for(let n=0;n<3;n++){let dx=(n-1)*13;path([[xx+dx,yy-139*u.scale],[xx+dx,yy-204-33*n]],'#9eadb5',1)}})}
   const bounce=impact>=0?Math.sin(PI*clamp(impact/110))*3:0;
   device(xx,yy-bounce,u.angle,u.scale,impact>=0?3*sm(0,55,impact):0);
   if(impact>=0)ground(u,impact,true);
  }
 });
 drawBeam(t);
 hud(t);
 const q=sm(80,380,t)*(1-sm(2740,2860,t));
 quote.style.opacity=String(q);q2.style.opacity=String(sm(1350,1630,t));
 const a=sm(3890,4380,t);title.style.opacity=String(a);title.style.transform='translateY(-50%) scale('+mix(1.065,1,a)+')';
 seek.value=String(t);time.textContent=(t/1000).toFixed(1)+' / 6.3초';
}
let pos=0,playing=false,origin=0,raf=0,prior=-999;
function stop(){playing=false;cancelAnimationFrame(raf);btn.textContent='연출 재생'}
function tick(now){if(!playing)return;pos=Math.min(D,now-origin);if(now-prior>32||pos===D){render(pos);prior=now}if(pos<D&&root.isConnected)raf=requestAnimationFrame(tick);else stop()}
function start(reset=false){if(reset||pos===D)pos=0;cancelAnimationFrame(raf);playing=true;origin=performance.now()-pos;prior=-999;btn.textContent='일시정지';raf=requestAnimationFrame(tick)}
btn.addEventListener('click',()=>playing?stop():start());again.addEventListener('click',()=>start(true));seek.addEventListener('input',()=>{stop();pos=Number(seek.value);render(pos)});
render(650);seek.value='0';time.textContent='0.0 / 6.3초';
return {render, dispose(){stop();}};
})();

  }},
  "cold-case": {duration:7000, rootId:"horizon-cold-case", html:"<div id=\"horizon-cold-case\">\n <div class=\"hc-stage\" aria-label=\"호라이즌 콜드 케이스 각성 연출\">\n  <canvas width=\"1600\" height=\"1000\" aria-hidden=\"true\"></canvas>\n  <div class=\"hc-status\" aria-hidden=\"true\"><span>SYSTEM BOOT / HORIZON</span><span>OPERATION SYSTEM – ONLINE</span></div>\n  <div class=\"hc-quote\" aria-hidden=\"true\"><span>기동 목적은,</span><span>인류 수호.</span></div>\n  <div class=\"hc-title\" aria-hidden=\"true\">\n   <div class=\"hc-grade\">ULTIMATE RARE</div>\n   <div class=\"hc-name\">호라이즌</div>\n   <div class=\"hc-line\"></div>\n   <div class=\"hc-form\">콜드 케이스</div>\n   <div class=\"hc-eng\">COLD CASE</div>\n  </div>\n </div>\n <div class=\"viz-row hc-controls\">\n  <button class=\"btn btn-primary hc-play\" type=\"button\">연출 재생</button>\n  <button class=\"btn hc-restart\" type=\"button\">다시 재생</button>\n  <output class=\"text-small tabular-nums hc-time\">0.0 / 7.0초</output>\n </div>\n <input class=\"form-range hc-seek\" type=\"range\" min=\"0\" max=\"7000\" step=\"10\" value=\"0\" aria-label=\"연출 재생 위치\">\n</div>", css:"\n#horizon-cold-case .hc-stage{position:relative;width:100%;aspect-ratio:8/5;overflow:hidden;isolation:isolate;container-type:inline-size;background:#040a13;color:#fff}\n#horizon-cold-case canvas{position:absolute;inset:0;width:100%;height:100%;display:block}\n#horizon-cold-case .hc-status{position:absolute;inset:4.2% 4.1% 5.7%;display:flex;align-items:flex-start;flex-direction:column;justify-content:space-between;opacity:0;pointer-events:none;color:#90c3d3;font-family:\"Courier New\",monospace;font-size:clamp(7px,1.16cqw,13px);letter-spacing:.34em;white-space:nowrap}\n#horizon-cold-case .hc-quote,#horizon-cold-case .hc-title{position:absolute;left:4%;right:4%;top:50%;transform:translateY(-50%);font-family:system-ui,\"Malgun Gothic\",\"Noto Sans KR\",sans-serif;text-align:center;pointer-events:none;opacity:0}\n#horizon-cold-case .hc-quote{font-size:clamp(17px,4.7cqw,43px);font-weight:850;line-height:1.8;color:#e8faff;text-shadow:0 0 14px #46a7d5,0 3px 10px #020d17}\n#horizon-cold-case .hc-quote span{display:block}\n#horizon-cold-case .hc-title{text-shadow:0 3px 9px #020914,0 0 20px #2468af}\n#horizon-cold-case .hc-grade{font-size:clamp(8px,1.6cqw,16px);letter-spacing:.46em;padding-left:.46em;color:#b3e8ff}\n#horizon-cold-case .hc-name{font-size:clamp(27px,7.1cqw,74px);font-weight:850;line-height:1.16;letter-spacing:.12em;padding-left:.12em;margin:1.5cqw 0 1.2cqw}\n#horizon-cold-case .hc-line{width:49%;height:1px;margin:0 auto 1.4cqw;background:linear-gradient(90deg,transparent,#50bfff,#efffff,#50bfff,transparent);box-shadow:0 0 10px #3cb8ff}\n#horizon-cold-case .hc-form{font-size:clamp(17px,4.35cqw,46px);font-weight:750;letter-spacing:.15em;padding-left:.15em;line-height:1.1}\n#horizon-cold-case .hc-eng{font-size:clamp(8px,1.5cqw,15px);margin-top:1.8cqw;letter-spacing:.44em;padding-left:.44em;color:#9bddff}\n#horizon-cold-case .hc-controls{margin:12px 0 6px}\n#horizon-cold-case .hc-time{margin-left:auto;white-space:nowrap}\n#horizon-cold-case .hc-seek{width:100%}\n", mount(shadow){


return (()=>{
'use strict';
const root=shadow.getElementById('horizon-cold-case'),cv=root.querySelector('canvas'),g=cv.getContext('2d'),quote=root.querySelector('.hc-quote'),q2=quote.children[1],title=root.querySelector('.hc-title'),btn=root.querySelector('.hc-play'),again=root.querySelector('.hc-restart'),seek=root.querySelector('.hc-seek'),time=root.querySelector('.hc-time');
const W=800,H=500,X=400,Y=250,D=7000,PI=Math.PI,TAU=2*PI;
const clamp=x=>Math.max(0,Math.min(1,x)),mix=(a,b,t)=>a+(b-a)*t;
function sm(a,b,t){let p=clamp((t-a)/(b-a));return p*p*(3-2*p)}
function alpha(a,fn){if(a<=0)return;g.save();g.globalAlpha*=clamp(a);fn();g.restore()}
function linear(x1,y1,x2,y2,s){let q=g.createLinearGradient(x1,y1,x2,y2);for(let [p,c] of s)q.addColorStop(p,c);return q}
function radial(x,y,r,s){let q=g.createRadialGradient(x,y,0,x,y,r);for(let [p,c] of s)q.addColorStop(p,c);return q}
function path(p,c,w=1){g.beginPath();g.moveTo(...p[0]);for(let i=1;i<p.length;i++)g.lineTo(...p[i]);g.strokeStyle=c;g.lineWidth=w;g.stroke()}
function poly(p,c,stroke,w=1){g.beginPath();g.moveTo(...p[0]);for(let i=1;i<p.length;i++)g.lineTo(...p[i]);g.closePath();if(c){g.fillStyle=c;g.fill()}if(stroke){g.lineWidth=w;g.strokeStyle=stroke;g.stroke()}}
function rng(seed){let s=seed|0;return()=>((s=Math.imul(s,1664525)+1013904223|0)>>>0)/4294967296}
const rand=rng(33871),chips=Array.from({length:38},()=>({x:rand()*840-20,r:rand()*28+9,y:rand(),side:rand()<.5?-1:1,angle:rand()*2.6-1.3,v:rand()*104+30,a:rand()*.68+.24}));
function sideBrackets(t){
 const appear=sm(150,680,t),vanish=1-sm(3510,3720,t),end=sm(4670,5200,t);
 alpha(Math.max(appear*vanish,end*.82),()=>{
  // The four static side brackets use the reference's horizontal-then-diagonal shape.
  for(const sx of [-1,1])for(const sy of [-1,1]){
   g.save();g.translate(X,Y);g.scale(sx,sy);
   const d=mix(25,0,appear);
   g.translate(d,0);
   g.shadowColor='#49b9eb';g.shadowBlur=10;
   path([[369,147],[269,147],[223,102]],'#4285a3',1.8);
   g.shadowBlur=0;
   path([[369,147],[269,147],[223,102]],'#78c4df5c',.65);
   g.restore();
  }
 });
}
function systemHud(t){
 const entry=sm(90,900,t),contract=sm(2550,3290,t),f=sm(120,630,t)*(1-sm(3410,3710,t));
 if(f<=0)return;
 // Positive Canvas rotation is clockwise. The whole dial arrives, aligns,
 // and then contracts together with its internal crosshair.
 const rotation=mix(-1.80,0,entry)+Math.max(0,t-900)*.00022+contract*.82;
 const k=mix(1.21,1,entry)*mix(1,.285,contract);
 alpha(f,()=>{
  g.translate(X,Y);g.rotate(rotation);g.scale(k,k);
  function arc(r,a,b,c,w){
   g.beginPath();g.arc(0,0,r,a,b);g.strokeStyle=c;g.lineWidth=w;g.stroke();
  }
  // Outer fine interrupted perimeter and five luminous segmented arcs.
  const perim=[[-3.12,-2.74],[-2.67,-2.55],[-2.47,-2.03],[-1.97,-1.64],[-1.55,-1.50],[-1.40,-.95],[-.87,-.74],[-.67,-.20],[-.13,-.08],[.02,.43],[.52,.68],[.77,1.18],[1.27,1.57],[1.65,1.71],[1.82,2.12],[2.21,2.58],[2.64,2.76],[2.84,3.0]];
  g.shadowColor='#54bcfa';g.shadowBlur=8;
  for(const [a,b] of perim)arc(181,a,b,'#4798bf',1.4);
  for(let i=0;i<5;i++){
   let a=-2.70+i*TAU/5;arc(166,a,a+.76,'#70c8ed',6.3);
  }
  g.shadowBlur=0;
  g.setLineDash([1.8,6.2]);arc(149,0,TAU,'#5e9eb6',1.35);g.setLineDash([]);
  // The inner hexagon turns counterclockwise while the outer circle turns clockwise.
  g.save();g.rotate(-2*rotation);
  poly([[0,-139],[120,-69],[120,69],[0,139],[-120,69],[-120,-69]],null,'#4e8ba5',1.75);
  for(let i=0;i<6;i++){let a=-.90+i*TAU/6;arc(111,a,a+.67,'#4989a4',2.1)}
  g.restore();
  // Four radial crosshair marks; they grow and shrink with the same dial.
  g.shadowColor='#40b5e5';g.shadowBlur=7;
  for(let i=0;i<4;i++){
   g.save();g.rotate(i*PI/2);
   path([[94,0],[164,0]],'#76b7ce',3.4);
   g.restore();
  }
  g.shadowBlur=0;
 });
}
function gem(t,coreOnly=false){
 const a=sm(2640,3160,t)*(1-sm(3565,3760,t));if(a<=0)return;
 const base=mix(.12,1,sm(2640,3200,t)),burst=mix(1,1.29,sm(3320,3550,t));
 const pulse=sm(3335,3500,t);
 alpha(a,()=>{
  g.translate(X,Y);g.scale(base*burst,base*burst);
  if(!coreOnly){g.fillStyle=radial(0,0,155,[[0,'#71dfff45'],[.55,'#43bff52a'],[1,'#2a82ce00']]);g.fillRect(-155,-155,310,310);
  const shell=[[0,-95],[78,0],[0,95],[-78,0]];
  g.shadowColor='#4dcfff';g.shadowBlur=17+13*pulse;
  poly(shell,'#0d324726','#d8fbff',5.2);
  }else{g.shadowColor='#98edff';g.shadowBlur=25+20*pulse;
  poly([[0,-48],[41,0],[0,48],[-41,0]],'#e8ffff','#78d8ff',1.6);}
  g.shadowBlur=0;
 });
}
function flash(t){
 const a=sm(3450,3560,t)*(1-sm(3620,3850,t));if(a<=0)return;
 alpha(a,()=>{
  g.fillStyle=radial(X,Y,600,[[0,'#ffffff'],[.29,'#efffff'],[.57,'#cef4ff'],[1,'#8dd5ff77']]);g.fillRect(0,0,W,H)
 });
}
function cut(t){
 const u=t-3830;if(u<0||u>1040)return;
 const head=sm(0,340,u),tail=sm(160,870,u),fade=1-sm(540,1040,u);
 const ax=mix(-110,910,tail),bx=mix(-110,910,head),w=51*(.78+.22*sm(50,300,u));
 const y=Y;
 if(bx>ax+1)alpha(fade,()=>{
  // A pure horizontal blade stroke: remove the exaggerated diamond-shaped wake.
  const l=bx-ax;
  const beam=linear(ax,0,bx,0,[[0,'#1c78e400'],[.12,'#2388f8a0'],[.58,'#259eff'],[.90,'#85dfff'],[1,'#f2ffff']]);
  g.shadowColor='#159dff';g.shadowBlur=27;
  path([[ax,y],[bx,y]],beam,10);
  g.shadowBlur=0;
  path([[ax,y],[bx,y]],linear(ax,0,bx,0,[[0,'#3cbeff00'],[.3,'#6fdbff'],[.85,'#ecffff'],[1,'#ffffff']]),2.8);
  alpha(.55,()=>{
   path([[ax+l*.08,y-4],[bx-l*.05,y-4]],'#89daff',1.1);
   path([[ax+l*.14,y+6],[bx-l*.11,y+6]],'#298dff',1.1);
  });
  g.fillStyle=radial(bx,y,40,[[0,'#e2ffffa5'],[.28,'#68cfff4b'],[1,'#2a8cff00']]);
  g.fillRect(bx-40,y-40,80,80);
 });
 // Residual thin horizontal blade path and short icy splinters, all generated along the cut.
 const remain=sm(0,275,u)*(1-sm(525,1040,u));
 alpha(remain*.86,()=>{
  const x=mix(0,800,head);
  g.shadowColor='#74d9ff';g.shadowBlur=12;
  path([[0,y],[x,y]],linear(0,0,x||1,0,[[0,'#3077dc39'],[.43,'#84d9ff'],[1,'#edffff']]),2.2);g.shadowBlur=0;
 });
 for(const d of chips){
  const at=clamp((d.x+30)/840)*285,k=u-at;if(k<=0||k>490)continue;
  const p=k/490,xx=d.x+44*p,yy=y+d.side*(13+d.v*p*.74),len=d.r*(1-p);
  alpha((1-p)*d.a*.85,()=>{poly([[xx-len,yy],[xx+len*.3,yy+d.side*2.7],[xx+len,yy+d.side*3],[xx+len*.12,yy-d.side]],d.side===1?'#5dbbff':'#c0f1ff')});
 }
}
function render(t){
 g.setTransform(2,0,0,2,0,0);g.globalAlpha=1;g.shadowBlur=0;g.lineJoin='round';
 g.fillStyle=radial(X,Y,505,[[0,'#0e2330'],[.50,'#091923'],[1,'#02080e']]);g.fillRect(0,0,W,H);
 sideBrackets(t);gem(t,false);systemHud(t);gem(t,true);flash(t);cut(t);
 const a=sm(4690,5220,t);
 // Low-key residual light gives the title room without a distracting permanent effect.
 alpha(a*.8,()=>{
  g.fillStyle=radial(X,Y,295,[[0,'#163c663d'],[.65,'#12305320'],[1,'#0b203000']]);g.fillRect(X-295,Y-295,590,590);
 });
 const q=sm(80,410,t)*(1-sm(2530,2770,t));quote.style.opacity=String(q);q2.style.opacity=String(sm(1430,1610,t));root.querySelector('.hc-status').style.opacity=String(Math.max(sm(180,660,t)*(1-sm(3410,3650,t)),a*.82));
 title.style.opacity=String(a);title.style.transform='translateY(-50%) scale('+mix(1.065,1,a)+')';
 seek.value=String(t);time.textContent=(t/1000).toFixed(1)+' / 7.0초';
}
let pos=0,playing=false,origin=0,raf=0,prior=-999;
function stop(){playing=false;cancelAnimationFrame(raf);btn.textContent='연출 재생'}
function tick(now){if(!playing)return;pos=Math.min(D,now-origin);if(now-prior>32||pos===D){render(pos);prior=now}if(pos<D&&root.isConnected)raf=requestAnimationFrame(tick);else stop()}
function start(reset=false){if(reset||pos===D)pos=0;cancelAnimationFrame(raf);playing=true;origin=performance.now()-pos;prior=-999;btn.textContent='일시정지';raf=requestAnimationFrame(tick)}
btn.addEventListener('click',()=>playing?stop():start());again.addEventListener('click',()=>start(true));seek.addEventListener('input',()=>{stop();pos=Number(seek.value);render(pos)});
render(650);seek.value='0';time.textContent='0.0 / 7.0초';
return {render, dispose(){stop();}};
})();

  }},
  "braidwood": {duration:6700, rootId:"alice-braidwood", html:"<div id=\"alice-braidwood\">\n <div class=\"ab-stage\" aria-label=\"앨리스 브레이드우드 각성 연출\">\n  <canvas width=\"1600\" height=\"1000\" aria-hidden=\"true\"></canvas>\n  <div class=\"ab-quote\" aria-hidden=\"true\"><span>이머전시 콜,</span><span>앨리스 출격하겠다!</span></div>\n  <div class=\"ab-title\" aria-hidden=\"true\">\n   <div class=\"ab-grade\">ULTIMATE RARE</div>\n   <div class=\"ab-name\">앨리스 브레이드우드</div>\n   <div class=\"ab-line\"></div>\n   <div class=\"ab-eng\">ALICE BRAIDWOOD</div>\n  </div>\n </div>\n <div class=\"viz-row ab-controls\">\n  <button class=\"btn btn-primary ab-play\" type=\"button\">연출 재생</button>\n  <button class=\"btn ab-restart\" type=\"button\">다시 재생</button>\n  <output class=\"text-small tabular-nums ab-time\">0.0 / 6.7초</output>\n </div>\n <input class=\"form-range ab-seek\" type=\"range\" min=\"0\" max=\"6700\" step=\"10\" value=\"0\" aria-label=\"연출 재생 위치\">\n</div>", css:"\n#alice-braidwood .ab-stage{position:relative;width:100%;aspect-ratio:8/5;overflow:hidden;isolation:isolate;container-type:inline-size;background:#0d0505;color:#fff}\n#alice-braidwood canvas{position:absolute;inset:0;width:100%;height:100%;display:block}\n#alice-braidwood .ab-quote,#alice-braidwood .ab-title{position:absolute;left:4%;right:4%;transform:translateY(-50%);font-family:system-ui,\"Malgun Gothic\",\"Noto Sans KR\",sans-serif;text-align:center;pointer-events:none;opacity:0}\n#alice-braidwood .ab-quote{top:50%;font-size:clamp(17px,4.7cqw,40px);font-weight:800;line-height:1.65;color:#fff3df;text-shadow:0 0 14px #e04c1a,0 3px 10px #160604}\n#alice-braidwood .ab-quote span{display:block}\n#alice-braidwood .ab-title{top:60%;text-shadow:0 3px 9px #140603,0 0 20px #a32917}\n#alice-braidwood .ab-grade{font-size:clamp(8px,1.6cqw,16px);letter-spacing:.41em;padding-left:.41em;color:#fbb08a}\n#alice-braidwood .ab-name{font-size:clamp(20px,5.7cqw,62px);font-weight:850;line-height:1.2;letter-spacing:.07em;padding-left:.07em;margin:1.5cqw 0 1.2cqw;color:#fffbf4}\n#alice-braidwood .ab-line{width:68%;height:1px;margin:0 auto 1.5cqw;background:linear-gradient(90deg,transparent,#b84523,#ffe1b6,#b84523,transparent);box-shadow:0 0 8px #e35e21}\n#alice-braidwood .ab-eng{font-size:clamp(8px,1.5cqw,15px);margin-top:1.8cqw;letter-spacing:.35em;padding-left:.35em;color:#feb38a}\n#alice-braidwood .ab-controls{margin:12px 0 6px}\n#alice-braidwood .ab-time{margin-left:auto;white-space:nowrap}\n#alice-braidwood .ab-seek{width:100%}\n", mount(shadow){


return (()=>{
'use strict';
const root=shadow.getElementById('alice-braidwood'),cv=root.querySelector('canvas'),g=cv.getContext('2d'),quote=root.querySelector('.ab-quote'),q2=quote.children[1],title=root.querySelector('.ab-title'),btn=root.querySelector('.ab-play'),again=root.querySelector('.ab-restart'),seek=root.querySelector('.ab-seek'),time=root.querySelector('.ab-time');
const W=800,H=500,X=400,Y=250,D=6700,PI=Math.PI,TAU=2*PI;
const clamp=x=>Math.max(0,Math.min(1,x)),mix=(a,b,t)=>a+(b-a)*t;
function sm(a,b,t){let p=clamp((t-a)/(b-a));return p*p*(3-2*p)}
function alpha(a,fn){if(a<=0)return;g.save();g.globalAlpha*=clamp(a);fn();g.restore()}
function linear(x1,y1,x2,y2,s){let q=g.createLinearGradient(x1,y1,x2,y2);for(let [p,c] of s)q.addColorStop(p,c);return q}
function radial(x,y,r,s){let q=g.createRadialGradient(x,y,0,x,y,r);for(let [p,c] of s)q.addColorStop(p,c);return q}
function path(p,c,w=1){g.beginPath();g.moveTo(...p[0]);for(let i=1;i<p.length;i++)g.lineTo(...p[i]);g.strokeStyle=c;g.lineWidth=w;g.stroke()}
function poly(p,c,stroke,w=1){g.beginPath();g.moveTo(...p[0]);for(let i=1;i<p.length;i++)g.lineTo(...p[i]);g.closePath();if(c){g.fillStyle=c;g.fill()}if(stroke){g.lineWidth=w;g.strokeStyle=stroke;g.stroke()}}
function rnd(seed){let s=seed|0;return()=>((s=Math.imul(s,1664525)+1013904223|0)>>>0)/4294967296}
const rng=rnd(913044);
const embers=Array.from({length:64},()=>({x:rng()*850-25,y:rng()*530,v:12+rng()*52,r:.5+rng()*2.1,j:rng(),p:rng()*TAU}));
const sparks=Array.from({length:54},()=>({angle:rng()*TAU,dist:55+rng()*265,v:10+rng()*41,w:.8+rng()*2.2,p:rng(),j:rng()*TAU}));
function bloom(x,y,r,col,a=1){alpha(a,()=>{g.fillStyle=radial(x,y,r,[[0,col],[1,'#ff510000']]);g.fillRect(x-r,y-r,r*2,r*2)})}
function emberField(t){
 const density=mix(.74,.38,sm(4000,4900,t));
 alpha(density,()=>{
  for(const e of embers){
   const x=(e.x+t*.015*(.6+e.j)+830)%850-25,y=H-((e.y+t*.0005*e.v)%560),f=.32+.68*(.5+.5*Math.sin(t*.004+e.p));
   alpha(f*.72,()=>{
    const c=e.j>.64?'#ffc27f':'#e75d2b';
    g.shadowColor='#fb6a22';g.shadowBlur=e.r*3;
    path([[x-e.r*2,y+e.r*2],[x,y]],c,e.r*.75);g.shadowBlur=0;
    if(e.r>1.7){g.beginPath();g.arc(x,y,e.r*.42,0,TAU);g.fillStyle='#ffd28f';g.fill()}
   });
  }
 });
}
function igniteLine(t){
 const u=t-2240;if(u<0||u>870)return;
 const head=sm(0,435,u),x=-25+850*head,z=1-sm(470,870,u);
 alpha(z,()=>{
  const c=linear(-25,0,x||1,0,[[0,'#d9380e55'],[.45,'#ff631b'],[.92,'#ffa134'],[1,'#fff6ba']]);
  g.shadowColor='#ff5d0b';g.shadowBlur=17;path([[-24,Y],[x,Y]],c,6);g.shadowBlur=0;
  path([[-24,Y],[x,Y]],'#fff1ab',1.8);
  bloom(x,Y,62,'#ffb450b0',.7);
  for(let i=0;i<33;i++){
   let e=embers[i],xx=x-i*18;
   if(xx<0)continue;
   let d=i/33,yy=Y+(i%2?-1:1)*(3+e.j*17+e.v*d*.8)*Math.sin(.3+i*.61+u*.004);
   alpha((1-d)*(.48+e.j*.4),()=>{path([[xx-13-e.r*3,yy+3],[xx,yy]],i%3?'#ff8529':'#ffd893',e.r*.85)});
  }
 });
}
const theta=-.79,dx=Math.cos(theta),dy=Math.sin(theta);
function thrust(t){
 const u=t-2900;if(u<0||u>760)return;
 const head=sm(0,380,u),tail=sm(140,680,u),a=1-sm(525,760,u);
 const start=-390,end=430,h=mix(start,end,head),l=mix(start,end,tail);
 if(h<=l+1)return;
 alpha(a,()=>{
  g.translate(X,Y);g.rotate(theta);
  // Layered curved fire tail: the impact travels through the center instead of stopping there.
  const w=45*(.75+.25*sm(70,360,u)),span=h-l;
  function flame(mult,fill,offset=0){
   const z=w*mult,m=mix(l,h,.70);
   g.beginPath();g.moveTo(l,offset);
   g.bezierCurveTo(l+span*.21,offset-z*.22,m-span*.07,offset-z*1.16,m+span*.13,offset-z*.34);
   g.bezierCurveTo(h-span*.10,offset-z*.26,h-5,offset-z*.08,h,offset);
   g.bezierCurveTo(h-4,offset+z*.13,m+span*.13,offset+z*.50,m-span*.09,offset+z*.71);
   g.bezierCurveTo(l+span*.22,offset+z*.27,l+span*.10,offset+z*.03,l,offset);g.closePath();g.fillStyle=fill;g.fill();
  }
  g.shadowColor='#fa3117';g.shadowBlur=22;
  flame(1.4,linear(l,0,h,0,[[0,'#d82d0900'],[.36,'#f33f1595'],[.75,'#ff6623'],[1,'#ffbd64']]));
  g.shadowBlur=0;
  flame(.88,linear(l,0,h,0,[[0,'#f3651b00'],[.48,'#ff9929d8'],[.87,'#ffcc6e'],[1,'#fff3be']]));
  flame(.34,linear(l,0,h,0,[[0,'#ffe59e00'],[.34,'#ffe28d'],[1,'#ffffed']]));
  bloom(h,0,68,'#ffcf83ac',.76);
  // Ragged, curved flame streamers behind the piercing streak.
  for(let j=0;j<10;j++){
   const p=(j+.6)/10,xx=mix(l,h,p),side=j%2?1:-1,yy=side*(8+18*Math.sin(p*PI)+8*embers[j].j);
   alpha((1-p)*.85,()=>{g.beginPath();g.moveTo(xx-55,yy*1.17);g.quadraticCurveTo(xx-18,yy*1.65,xx+20,yy*.27);g.strokeStyle=j%3===0?'#ffd677':'#fc6e24';g.lineWidth=1.4+embers[j].j*2.5;g.stroke()});
  }
 });
}
function shockwave(t){
 // The thrust crosses the target at the middle of the screen; only then does the shock open.
 const u=t-3095;if(u<0||u>1050)return;
 const p=clamp(u/800),q=sm(0,790,u),f=1-sm(390,1030,u);
 alpha(f,()=>{
  g.translate(X,Y);g.rotate(theta+PI/2);
  // Shock rings spread in the plane perpendicular to the uppercut.
  for(let ring=0;ring<3;ring++){
   const v=u-ring*67;if(v<0)continue;
   const k=sm(0,800,v),radius=22+k*275,minor=15+k*147,fade=(1-sm(180,850,v))*(ring===0?1:.66);
   alpha(fade,()=>{
    // Smooth, geometrically true projected shock rings.
    function ringStroke(c,w){g.beginPath();g.ellipse(0,0,radius,minor,0,0,TAU);g.strokeStyle=c;g.lineWidth=w;g.stroke()}
    g.shadowColor='#ff5b12';g.shadowBlur=16;
    ringStroke('#ef4d198e',9-ring*2);g.shadowBlur=0;
    ringStroke(ring===0?'#ffb157':'#ff8b36',3.4-ring*.65);
    ringStroke('#ffe5ae',.9);
   });
  }
 });
 const hit=sm(0,58,u)*(1-sm(100,380,u));bloom(X,Y,168,'#ffebaa',hit*.85);
 alpha(hit*.28,()=>{g.fillStyle=radial(X,Y,470,[[0,'#fff6ce'],[.36,'#ff6b29b0'],[1,'#f5401800']]);g.fillRect(0,0,W,H)});
 // Directional shrapnel of heat and sparks originates at the collision point.
 for(const s of sparks){
  const r=(s.dist*p),xx=X+Math.cos(s.angle)*r+dx*65*p,yy=Y+Math.sin(s.angle)*r+dy*65*p;
  const z=(1-p)*s.p;
  alpha(z,()=>{const L=s.v*(1-p);path([[xx-Math.cos(s.angle)*L,yy-Math.sin(s.angle)*L],[xx,yy]],s.p>.5?'#ffc46c':'#ef6829',s.w)});
 }
}
function eyes(t){
 const a=sm(3970,4310,t);if(a<=0)return;
 const settle=sm(4530,5060,t),scale=mix(1,.69,settle),cy=mix(244,143,settle);
 const ignite=sm(3970,4110,t)*(1-sm(4220,4490,t));
 alpha(a,()=>{
  // The eyes emerge at full size with a white-hot, slashed silhouette,
  // then settle upward to make room for the title.
  g.translate(X,cy);g.scale(scale,scale);
  for(const side of [-1,1]){
   g.save();g.scale(side,1);
   const outer=[[63,52],[105,2],[176,-57],[324,-109],[291,-73],[250,-36],[177,10],[98,45]];
   g.shadowColor='#ff1800';g.shadowBlur=39+ignite*22;
   poly(outer,'#ed2413');
   g.shadowBlur=17;
   poly([[71,48],[113,2],[178,-49],[304,-97],[267,-57],[244,-39],[201,-14],[169,8],[104,41]],'#ff4723');
   // A filled white-hot center with irregular, angular streaks and no pupil.
   g.shadowColor='#ff5331';g.shadowBlur=13;
   poly([[80,46],[126,5],[147,-8],[115,1],[185,-49],[288,-91],[267,-74],[288,-80],[235,-41],[257,-51],[206,-8],[176,4],[200,-5],[151,24],[103,42]],'#fff9e9');
   g.shadowBlur=0;
   path([[61,62],[139,35],[238,-4]],'#ff6b45',1.15);
   path([[68,51],[158,16],[225,-22]],'#fff3da',1.45);
   path([[167,-64],[247,-88],[286,-100]],'#ffb071',1.3);
   path([[163,34],[225,5],[254,-13]],'#ff683f',1.2);
   path([[100,43],[198,3],[265,-51]],'#ff3d1e',1.1);
   g.restore();
  }
 });
}
function render(t){
 g.setTransform(2,0,0,2,0,0);g.globalAlpha=1;g.shadowBlur=0;g.lineJoin='round';g.lineCap='round';
 g.fillStyle=radial(X,Y,515,[[0,'#2c120c'],[.55,'#180908'],[1,'#060306']]);g.fillRect(0,0,W,H);
 emberField(t);igniteLine(t);thrust(t);shockwave(t);eyes(t);
 const q=sm(70,390,t)*(1-sm(2180,2380,t));quote.style.opacity=String(q);q2.style.opacity=String(sm(735,1000,t));
 const a=sm(4700,5150,t);title.style.opacity=String(a);title.style.transform='translateY(-50%) scale('+mix(1.075,1,a)+')';
 seek.value=String(t);time.textContent=(t/1000).toFixed(1)+' / 6.7초';
}
let pos=0,playing=false,origin=0,raf=0,prior=-999;
function stop(){playing=false;cancelAnimationFrame(raf);btn.textContent='연출 재생'}
function tick(now){if(!playing)return;pos=Math.min(D,now-origin);if(now-prior>32||pos===D){render(pos);prior=now}if(pos<D&&root.isConnected)raf=requestAnimationFrame(tick);else stop()}
function start(reset=false){if(reset||pos===D)pos=0;cancelAnimationFrame(raf);playing=true;origin=performance.now()-pos;prior=-999;btn.textContent='일시정지';raf=requestAnimationFrame(tick)}
btn.addEventListener('click',()=>playing?stop():start());again.addEventListener('click',()=>start(true));seek.addEventListener('input',()=>{stop();pos=Number(seek.value);render(pos)});
render(650);seek.value='0';time.textContent='0.0 / 6.7초';
return {render, dispose(){stop();}};
})();

  }},
  "yeonhwa": {duration:6380, rootId:"yeonhwa-ink-dragon", html:"<div id=\"yeonhwa-ink-dragon\">\n <div class=\"yh-stage\" aria-label=\"연화 각성 연출\">\n  <canvas width=\"1600\" height=\"1000\" aria-hidden=\"true\"></canvas>\n  <div class=\"yh-quote\" aria-hidden=\"true\"><span>제 8식 전개,</span><span>적을 섬멸할게요.</span></div>\n  <div class=\"yh-title\" aria-hidden=\"true\">\n   <div class=\"yh-grade\">ULTIMATE RARE</div>\n   <div class=\"yh-name\">연화</div>\n   <div class=\"yh-line\"></div>\n   <div class=\"yh-eng\">YEONHWA</div>\n  </div>\n </div>\n <div class=\"viz-row yh-controls\">\n  <button class=\"btn btn-primary yh-play\" type=\"button\">연출 재생</button>\n  <button class=\"btn yh-restart\" type=\"button\">다시 재생</button>\n  <output class=\"text-small tabular-nums yh-time\">0.0 / 6.4초</output>\n </div>\n <input class=\"form-range yh-seek\" type=\"range\" min=\"0\" max=\"6380\" step=\"10\" value=\"0\" aria-label=\"연출 재생 위치\">\n</div>", css:"\n#yeonhwa-ink-dragon .yh-stage{position:relative;width:100%;aspect-ratio:8/5;overflow:hidden;isolation:isolate;container-type:inline-size;background:#202327;color:#17191b}\n#yeonhwa-ink-dragon canvas{position:absolute;inset:0;width:100%;height:100%;display:block}\n#yeonhwa-ink-dragon .yh-quote,#yeonhwa-ink-dragon .yh-title{position:absolute;left:4%;right:4%;top:50%;transform:translateY(-50%);font-family:system-ui,\"Malgun Gothic\",\"Noto Sans KR\",sans-serif;text-align:center;pointer-events:none;opacity:0}\n#yeonhwa-ink-dragon .yh-quote{font-size:clamp(17px,4.7cqw,42px);font-weight:850;line-height:1.65;color:#f5f5f2;text-shadow:0 2px 7px #161b20,0 0 15px #41464a}\n#yeonhwa-ink-dragon .yh-quote span{display:block}\n#yeonhwa-ink-dragon .yh-title{text-shadow:0 3px 9px #030406,0 0 20px #b7bdc42f;color:#f8f8f6}\n#yeonhwa-ink-dragon .yh-grade{font-size:clamp(8px,1.6cqw,16px);letter-spacing:.45em;padding-left:.45em;color:#b8bec7}\n#yeonhwa-ink-dragon .yh-name{font-size:clamp(26px,8.1cqw,82px);font-weight:850;line-height:1.16;letter-spacing:.19em;padding-left:.19em;margin:1.5cqw 0 1.2cqw}\n#yeonhwa-ink-dragon .yh-line{width:52%;height:1px;margin:0 auto 1.5cqw;background:linear-gradient(90deg,transparent,#9299a6,#fff,#9299a6,transparent);box-shadow:0 0 6px #c6cadb}\n#yeonhwa-ink-dragon .yh-eng{font-size:clamp(8px,1.5cqw,15px);margin-top:1.8cqw;letter-spacing:.44em;padding-left:.44em;color:#bfc2c9}\n#yeonhwa-ink-dragon .yh-controls{margin:12px 0 6px}\n#yeonhwa-ink-dragon .yh-time{margin-left:auto;white-space:nowrap}\n#yeonhwa-ink-dragon .yh-seek{width:100%}\n", mount(shadow){

return (()=>{
'use strict';
const root=shadow.getElementById('yeonhwa-ink-dragon'),cv=root.querySelector('canvas'),ctx=cv.getContext('2d'),quote=root.querySelector('.yh-quote'),q2=quote.children[1],title=root.querySelector('.yh-title'),btn=root.querySelector('.yh-play'),again=root.querySelector('.yh-restart'),seek=root.querySelector('.yh-seek'),time=root.querySelector('.yh-time');
let g=ctx;
const W=800,H=500,X=400,Y=250,D=6380,PI=Math.PI,TAU=2*PI,S=2;
const clamp=x=>Math.max(0,Math.min(1,x)),mix=(a,b,t)=>a+(b-a)*t;
function sm(a,b,t){let p=clamp((t-a)/(b-a));return p*p*(3-2*p)}
function alpha(a,fn){if(a<=0)return;g.save();g.globalAlpha*=clamp(a);fn();g.restore()}
function linear(x1,y1,x2,y2,s){let q=g.createLinearGradient(x1,y1,x2,y2);for(let [p,c] of s)q.addColorStop(p,c);return q}
function radial(x,y,r,s){let q=g.createRadialGradient(x,y,0,x,y,r);for(let [p,c] of s)q.addColorStop(p,c);return q}
function path(p,c,w=1){if(p.length<2)return;g.beginPath();g.moveTo(...p[0]);for(let i=1;i<p.length;i++)g.lineTo(...p[i]);g.strokeStyle=c;g.lineWidth=w;g.stroke()}
function poly(p,c,stroke,w=1){if(p.length<3)return;g.beginPath();g.moveTo(...p[0]);for(let i=1;i<p.length;i++)g.lineTo(...p[i]);g.closePath();if(c){g.fillStyle=c;g.fill()}if(stroke){g.lineWidth=w;g.strokeStyle=stroke;g.stroke()}}
function rng(seed){let s=seed|0;return()=>((s=Math.imul(s,1664525)+1013904223|0)>>>0)/4294967296}
// Original continuous Eastern-dragon silhouette, built around one spine.
const control=[[783,486],[664,478],[529,456],[390,417],[262,365],[160,299],[95,226],[73,157],[105,94],[178,59],[287,44],[418,44],[544,58],[650,94],[697,153],[699,207],[668,236],[616,240],[563,226],[516,211],[474,218]];
function cat(a,b,c,d,t){return .5*((2*b)+(-a+c)*t+(2*a-5*b+4*c-d)*t*t+(-a+3*b-3*c+d)*t*t*t)}
const spine=[];
for(let i=0;i<control.length-1;i++){
 const a=control[Math.max(0,i-1)],b=control[i],c=control[i+1],d=control[Math.min(control.length-1,i+2)];
 for(let j=0;j<15;j++){let u=j/15;spine.push([cat(a[0],b[0],c[0],d[0],u),cat(a[1],b[1],c[1],d[1],u)])}
}
spine.push(control[control.length-1]);
const arcLength=[0];for(let i=1;i<spine.length;i++)arcLength[i]=arcLength[i-1]+Math.hypot(spine[i][0]-spine[i-1][0],spine[i][1]-spine[i-1][1]);
const total=arcLength.at(-1),N=spine.length;
const brush=spine.map(([x,y],i)=>{
 const a=spine[Math.max(0,i-1)],b=spine[Math.min(N-1,i+1)],dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy)||1,p=arcLength[i]/total;
 // A tapered tail, narrow shoulders, and restrained neck width.
 const w=1.2+16.7*Math.pow(p,.70)+5.5*Math.sin(PI*p)+1.5*Math.sin(PI*3*p)*Math.sin(PI*p);
 return {x,y,nx:-dy/len,ny:dx/len,w,p,ang:Math.atan2(dy,dx)};
});
const rand=rng(229544);
const flecks=Array.from({length:220},()=>({i:Math.floor(rand()*(N-1)),side:rand()<.5?-1:1,k:rand(),length:rand()*15+2,opacity:rand()*.4+.1}));
function background(t){
 const light=sm(1590,2050,t);
 const inner=light>.01?radial(395,230,545,[[0,'#74797e'],[.41,'#53585d'],[.78,'#292d31'],[1,'#111417']]):radial(X,Y,560,[[0,'#42464a'],[.58,'#30343a'],[1,'#14171c']]);
 g.fillStyle=radial(X,Y,560,[[0,'#42464a'],[.58,'#30343a'],[1,'#14171c']]);g.fillRect(0,0,W,H);
 alpha(light,()=>{g.fillStyle=inner;g.fillRect(0,0,W,H)});
}
// Low waves of diluted grey ink, painted behind the dragon; no early residual lines.
function inkWaves(t){
 const a=sm(1785,2260,t);if(a<=0)return;
 const drift=12*Math.sin((t-1785)*.0018),rise=8*(1-a);
 const curves=[
  {y:313,amp:27,w:6.1,col:'#a2a6aa',alpha:.35,phase:0},
  {y:342,amp:24,w:1.8,col:'#c0c4c6',alpha:.48,phase:19},
  {y:383,amp:20,w:5.0,col:'#747b80',alpha:.42,phase:-38},
  {y:420,amp:17,w:1.6,col:'#aeb2b4',alpha:.32,phase:6},
  {y:473,amp:15,w:3.3,col:'#73797d',alpha:.28,phase:49}
 ];
 for(const v of curves){
  alpha(a*v.alpha,()=>{
   const x=drift+v.phase,y=v.y+rise,m=v.amp;
   g.beginPath();g.moveTo(-160+x,y+m*.32);
   g.bezierCurveTo(-45+x,y+m*1.1,40+x,y-m*.8,150+x,y-m*.64);
   g.bezierCurveTo(270+x,y-m*.72,300+x,y+m*.79,425+x,y+m*.52);
   g.bezierCurveTo(540+x,y+m*.26,576+x,y-m*.85,685+x,y-m*.51);
   g.bezierCurveTo(776+x,y-m*.22,840+x,y+m*.78,960+x,y+m*.28);
   g.strokeStyle=v.col;g.lineWidth=v.w;g.stroke();
  });
 }
}
function preTrace(t){
 const p=sm(1770,2110,t),a=sm(1770,1880,t)*(1-sm(2150,2420,t));
 if(p<=0||a<=0)return;
 const trace=brush.filter(b=>b.p<=p).map(b=>[b.x,b.y]);
 if(trace.length<2)return;
 alpha(a,()=>{
  path(trace,'#6a7072',4.1);path(trace,'#a5a8aa',1.4);
  const pt=trace[trace.length-1];g.shadowColor='#e2e5e6';g.shadowBlur=7;path(trace.slice(-13),'#eef0ee',2.3);g.shadowBlur=0;
  g.fillStyle='#f5f5f0';g.beginPath();g.arc(pt[0],pt[1],1.8,0,TAU);g.fill();
 });
}
function inkBody(t){
 const prog=sm(1990,2750,t);if(prog<=0)return;
 const count=brush.findIndex(b=>b.p>prog);const n=prog>=1||count<0?N:Math.max(2,count);
 const visible=brush.slice(0,n),leading=visible.length-1;
 function ribbon(expand,offset,rough,fill){
  let L=[],R=[];
  visible.forEach((b,i)=>{
   const end=clamp((leading-i)/8),taper=prog<.995?(.24+.76*end):1;
   const w=b.w*taper*expand;
   const a=w*(1+rough*(.075*Math.sin(i*2.83)+.10*Math.sin(i*.77)+.065*Math.sin(i*.141))),c=w*(1+rough*(.064*Math.sin(i*2.16+1)+.08*Math.sin(i*.91)+.05*Math.sin(i*.193+2)));
   L.push([b.x+b.nx*(a+offset),b.y+b.ny*(a+offset)]);
   R.push([b.x-b.nx*(c-offset),b.y-b.ny*(c-offset)]);
  });
  poly(L.concat(R.reverse()),fill);
 }
 // Tissue-thin charcoal wash beneath the dark ink, then a connected brush ribbon.
 ribbon(1.29,-1.4,1.25,'#252a2a35');
 ribbon(1.12,1.1,1.18,'#26292878');
 // Sparse, recurved ink spines on the outer ridge; the bases disappear into the body.
 for(let i=19;i<leading-6;i+=11){
  const b=brush[i];if(b.p<.13)continue;
  const side=-1,tx=Math.cos(b.ang),ty=Math.sin(b.ang),nx=b.nx*side,ny=b.ny*side;
  const l=6+10*b.p,span=9+10*b.p,pt=(t,n)=>[b.x+tx*t+nx*n,b.y+ty*t+ny*n];
  alpha(sm(b.p,b.p+.03,prog)*.85,()=>{
   g.beginPath();g.moveTo(...pt(-span,b.w*.68));
   g.quadraticCurveTo(...pt(-span*.94,b.w+l*.72),...pt(-span*.72,b.w+l));
   g.quadraticCurveTo(...pt(-span*.12,b.w+l*.15),...pt(span*.63,b.w*.82));
   g.closePath();g.fillStyle='#17191a';g.fill();
  });
 }
 ribbon(1,0,.67,'#101314');
 // Long bristle strokes provide brush texture; they move with the same spine.
 for(let j=0;j<5;j++){
  const offset=(j-2)*.19,pts=visible.map((b,i)=>[b.x+b.nx*b.w*(offset+.055*Math.sin(i*.35+j)),b.y+b.ny*b.w*(offset+.055*Math.sin(i*.35+j))]);
  alpha(.17+(j===2?.12:0),()=>path(pts,j%2?'#747879':'#030405',1.3+j*.33));
 }
 for(const f of flecks){
  if(f.i>=leading-2)continue;
  const b=brush[f.i],w=b.w,xx=b.x+b.nx*f.side*(w*(.93+.12*f.k)),yy=b.y+b.ny*f.side*(w*(.93+.12*f.k)),l=f.length*(.4+.6*b.p),tx=Math.cos(b.ang),ty=Math.sin(b.ang);
  alpha(f.opacity,()=>path([[xx-l*tx,yy-l*ty],[xx+b.nx*f.side*f.k*4,yy+b.ny*f.side*f.k*4]],'#151717',.7+f.k*1.5));
 }
}
function dragonHead(t){
 const a=sm(2750,3020,t);if(a<=0)return;
 const b=brush.at(-1);
 alpha(a,()=>{
  g.translate(b.x,b.y);
  if(Math.cos(b.ang)<0){g.rotate(b.ang+(b.ang>0?-PI:PI));g.scale(-1,1)}else g.rotate(b.ang);
  // Paint a larger but continuous Eastern dragon head in layered ink.
  const k=mix(.79,1,a);g.scale(k,k);
  function shape(fill,draw){g.beginPath();draw(g);g.closePath();g.fillStyle=fill;g.fill()}
  function curve(col,w,draw){g.beginPath();draw(g);g.strokeStyle=col;g.lineWidth=w;g.stroke()}
  // Far antler with a backward-swept fork.
  shape('#343737',c=>{
   c.moveTo(32,-28);c.bezierCurveTo(29,-45,15,-65,9,-76);
   c.quadraticCurveTo(24,-70,33,-57);c.quadraticCurveTo(37,-69,29,-83);
   c.quadraticCurveTo(52,-72,48,-53);c.quadraticCurveTo(51,-41,48,-26);
  });
  // Long near antler, with the shape of carved brushwork rather than a triangle.
  shape('#0b0d0e',c=>{
   c.moveTo(10,-29);c.bezierCurveTo(10,-44,-5,-62,-21,-76);
   c.bezierCurveTo(-3,-73,8,-64,16,-55);
   c.quadraticCurveTo(13,-76,0,-88);c.bezierCurveTo(23,-83,33,-68,32,-50);
   c.quadraticCurveTo(42,-43,40,-28);
  });
  curve('#5b5e5e',1.3,c=>{c.moveTo(18,-36);c.quadraticCurveTo(22,-61,6,-77)});
  // Swept mane and cheek tufts join into the neck.
  shape('#101314',c=>{
   c.moveTo(29,-29);c.bezierCurveTo(9,-47,-3,-43,-34,-59);
   c.quadraticCurveTo(-19,-42,-14,-36);
   c.quadraticCurveTo(-43,-42,-68,-37);c.quadraticCurveTo(-43,-30,-33,-23);
   c.quadraticCurveTo(-56,-26,-77,-16);c.quadraticCurveTo(-55,-17,-41,-9);
   c.bezierCurveTo(-45,8,-62,21,-76,28);c.quadraticCurveTo(-46,23,-31,14);
   c.quadraticCurveTo(-42,33,-58,44);c.quadraticCurveTo(-23,39,-12,23);
   c.bezierCurveTo(6,17,24,5,29,-29);
  });
  // Jaw, broad temple, furrowed brow, and snout.
  shape('#111516',c=>{
   c.moveTo(-41,-14);c.bezierCurveTo(-19,-23,-11,-31,7,-34);
   c.bezierCurveTo(25,-45,47,-44,61,-27);
   c.quadraticCurveTo(76,-27,84,-16);
   c.bezierCurveTo(98,-18,116,-18,125,-6);
   c.quadraticCurveTo(132,3,122,11);
   c.bezierCurveTo(109,16,97,12,86,15);
   c.bezierCurveTo(101,20,104,29,95,35);
   c.quadraticCurveTo(78,38,64,29);
   c.bezierCurveTo(54,43,38,43,22,30);
   c.quadraticCurveTo(5,30,-12,16);c.lineTo(-41,14);
  });
  shape('#242829',c=>{
   c.moveTo(9,-30);c.bezierCurveTo(30,-42,47,-33,57,-22);
   c.quadraticCurveTo(65,-14,75,-12);
   c.quadraticCurveTo(85,-8,106,-11);c.quadraticCurveTo(117,-10,120,-4);
   c.quadraticCurveTo(109,10,91,5);c.bezierCurveTo(76,8,61,6,58,14);
   c.bezierCurveTo(42,25,27,21,14,6);c.quadraticCurveTo(3,-11,9,-30);
  });
  // Flowing beard and chin whisk.
  shape('#0d1011',c=>{
   c.moveTo(26,19);c.quadraticCurveTo(42,38,60,28);
   c.quadraticCurveTo(55,51,35,57);c.quadraticCurveTo(45,46,39,38);
   c.quadraticCurveTo(21,54,1,46);c.quadraticCurveTo(19,40,20,29);
   c.quadraticCurveTo(1,36,-15,28);c.quadraticCurveTo(9,27,16,15);
  });
  // The brow hardens the expression; a small red eye is the only saturated color.
  shape('#101214',c=>{c.moveTo(32,-24);c.quadraticCurveTo(49,-30,68,-15);c.lineTo(56,-10);c.quadraticCurveTo(42,-14,32,-24)});
  g.save();g.shadowColor='#df2921';g.shadowBlur=11;
  poly([[39,-21],[59,-15],[52,-8],[44,-11]],'#f44332');g.restore();
  poly([[42,-20],[55,-15],[50,-12]],'#ffb7a1');
  curve('#656767',1.7,c=>{c.moveTo(30,-29);c.quadraticCurveTo(43,-32,56,-23)});
  curve('#6e7070',1.45,c=>{c.moveTo(67,-14);c.quadraticCurveTo(76,-11,83,-4)});
  curve('#777977',1.15,c=>{c.moveTo(99,-3);c.quadraticCurveTo(108,-7,112,-2)});
  curve('#90908c',1.25,c=>{c.moveTo(65,13);c.bezierCurveTo(78,16,92,9,112,12)});
  poly([[87,13],[91,21],[96,14]],'#a9aba6');
  // Broad curved upper whiskers; ends taper to fine ink.
  shape('#101314',c=>{
   c.moveTo(100,4);c.bezierCurveTo(127,-6,142,-1,164,-17);
   c.bezierCurveTo(160,2,141,9,125,4);c.quadraticCurveTo(114,0,100,8);
  });
  curve('#232627',2.3,c=>{c.moveTo(102,9);c.bezierCurveTo(132,22,137,47,168,35)});
  curve('#4f5353',.95,c=>{c.moveTo(111,10);c.bezierCurveTo(139,22,143,42,175,39)});
  curve('#4b5050',1.8,c=>{c.moveTo(-30,-7);c.quadraticCurveTo(8,-25,13,-9)});
  curve('#3e4243',1.4,c=>{c.moveTo(1,16);c.quadraticCurveTo(-31,18,-54,34)});
 });
}
const off=document.createElement('canvas');off.width=W*S;off.height=H*S;const offCtx=off.getContext('2d');let cached=false;
function inkScene(t){background(t);inkWaves(t);preTrace(t);inkBody(t);dragonHead(t)}
function blade(t){
 const u=t-3100;if(u<0||u>700)return;
 const lead=sm(0,240,u),fade=1-sm(220,700,u);
 if(lead<=0)return;
 const x=mix(840,-45,lead),y=mix(-50,550,lead);
 const sx=840,sy=-50,dx=x-sx,dy=y-sy,len=Math.hypot(dx,dy)||1,nx=-dy/len,ny=dx/len;
 const point=(f,offset=0)=>[sx+dx*f+nx*offset,sy+dy*f+ny*offset];
 alpha(fade,()=>{
  // A black cut wrapped in deep crimson and a narrow scarlet edge.
  const width=13+8*Math.sin(PI*lead);
  g.shadowColor='#ff170e';g.shadowBlur=25;
  poly([point(0,0),point(.21,width*.62),point(.61,width),point(.90,width*.43),point(1,0),point(.80,-width*.35),point(.36,-width*.52)],'#a80e0b');
  g.shadowBlur=0;
  poly([point(0,0),point(.22,width*.26),point(.62,width*.48),point(1,0),point(.83,-width*.20),point(.35,-width*.26)],'#08050a');
  path([point(.025,width*.04),point(.21,width*.61),point(.61,width*.94),point(.90,width*.41),point(1)],'#ff4a34',1.3);
  path([point(.02,0),point(.35,-width*.52),point(.80,-width*.35),point(1)],'#e51d17',2.1);
  alpha(.62,()=>{path([point(.15,width*1.23),point(.56,width*1.39),point(.83,width*.85)],'#b91a15',1.2);path([point(.26,-width*.95),point(.79,-width*.75)],'#4d080b',2.1)});
 });
}
// Break the actual completed dragon scene into asymmetrical shards, not plain polygons.
const rim=[[0,0],[161,0],[374,0],[627,0],[800,0],[800,103],[800,281],[800,500],[634,500],[442,500],[218,500],[0,500],[0,330],[0,158]];
const center=[400,250],prng=rng(9472);
const inner=rim.map(([x,y],i)=>{const p=.43+prng()*.24;return [mix(center[0],x,p)+(prng()-.5)*24,mix(center[1],y,p)+(prng()-.5)*18]});
const shards=[];
for(let i=0;i<rim.length;i++){
 const j=(i+1)%rim.length;
 shards.push({p:[center,inner[i],inner[j]],v:.22+prng()*.40,r:(prng()-.5)*.75});
 shards.push({p:[inner[i],rim[i],rim[j],inner[j]],v:.30+prng()*.52,r:(prng()-.5)*.73});
}
function fracture(t){
 const u=t-3440;if(u<0||u>1020)return;
 if(!cached){
  const prior=g;g=offCtx;g.setTransform(S,0,0,S,0,0);g.globalAlpha=1;g.lineCap='round';g.lineJoin='round';inkScene(3080);g=prior;cached=true;
 }
 const p=sm(0,950,u),fade=1-sm(630,1020,u);
 alpha(fade,()=>{
  for(const s of shards){
   const cx=s.p.reduce((a,v)=>a+v[0],0)/s.p.length,cy=s.p.reduce((a,v)=>a+v[1],0)/s.p.length;
   g.save();g.translate(cx+(cx-X)*p*s.v,cy+(cy-Y)*p*s.v+75*p*p);g.rotate(s.r*p);g.translate(-cx,-cy);
   g.beginPath();g.moveTo(...s.p[0]);for(let j=1;j<s.p.length;j++)g.lineTo(...s.p[j]);g.closePath();g.clip();
   g.drawImage(off,0,0,W,H);path(s.p.concat([s.p[0]]),'#f1f2f1b3',1.4);alpha((1-sm(80,330,u))*.58,()=>path(s.p.concat([s.p[0]]),'#eb362b',1.65));g.restore();
  }
 });
 const hit=sm(0,70,u)*(1-sm(100,410,u));alpha(hit*.48,()=>{g.fillStyle=radial(X,Y,550,[[0,'#ffffff'],[.4,'#e0e5e7a0'],[1,'#dde0e900']]);g.fillRect(0,0,W,H)});
}
function render(t){
 g=ctx;g.setTransform(S,0,0,S,0,0);g.globalAlpha=1;g.shadowBlur=0;g.lineJoin='round';g.lineCap='round';
 if(t<3440){inkScene(t);blade(t)}
 else{
  g.fillStyle=radial(X,Y,505,[[0,'#25292e'],[.54,'#15181c'],[1,'#05070a']]);g.fillRect(0,0,W,H);
  fracture(t);blade(t);
 }
 const q=sm(80,410,t)*(1-sm(1580,1820,t));quote.style.opacity=String(q);q2.style.opacity=String(sm(620,850,t));
 const a=sm(4210,4690,t);title.style.opacity=String(a);title.style.transform='translateY(-50%) scale('+mix(1.065,1,a)+')';
 seek.value=String(t);time.textContent=(t/1000).toFixed(1)+' / 6.4초';
}
let pos=0,playing=false,origin=0,raf=0,prior=-999;
function stop(){playing=false;cancelAnimationFrame(raf);btn.textContent='연출 재생'}
function tick(now){if(!playing)return;pos=Math.min(D,now-origin);if(now-prior>32||pos===D){render(pos);prior=now}if(pos<D&&root.isConnected)raf=requestAnimationFrame(tick);else stop()}
function start(reset=false){if(reset||pos===D)pos=0;cancelAnimationFrame(raf);playing=true;origin=performance.now()-pos;prior=-999;btn.textContent='일시정지';raf=requestAnimationFrame(tick)}
btn.addEventListener('click',()=>playing?stop():start());again.addEventListener('click',()=>start(true));seek.addEventListener('input',()=>{stop();pos=Number(seek.value);render(pos)});
render(650);seek.value='0';time.textContent='0.0 / 6.4초';
return {render, dispose(){stop();}};
})();

  }},
  "fenrir": {duration:7600, rootId:"yoomina-fenrir", html:"<div id=\"yoomina-fenrir\">\n <div class=\"ym-stage\" aria-label=\"유미나 타입 펜릴 각성 연출\">\n  <canvas width=\"1600\" height=\"1000\" aria-hidden=\"true\"></canvas>\n  <div class=\"ym-quote\" aria-hidden=\"true\">전력으로 맞서겠어!</div>\n  <div class=\"ym-title\" aria-hidden=\"true\">\n   <div class=\"ym-grade\">ULTIMATE RARE</div>\n   <div class=\"ym-name\">유미나</div>\n   <div class=\"ym-line\"></div>\n   <div class=\"ym-sub\">타입 : 펜릴</div>\n   <div class=\"ym-eng\">TYPE : FENRIR</div>\n  </div>\n </div>\n <div class=\"viz-row ym-controls\">\n  <button class=\"btn btn-primary ym-play\" type=\"button\">연출 재생</button>\n  <button class=\"btn ym-restart\" type=\"button\">다시 재생</button>\n  <output class=\"text-small tabular-nums ym-time\">0.0 / 7.6초</output>\n </div>\n <label class=\"sr-only\" for=\"ym-seek\">연출 재생 위치</label>\n <input id=\"ym-seek\" class=\"form-range ym-seek\" type=\"range\" min=\"0\" max=\"7600\" step=\"10\" value=\"0\">\n</div>", css:"\n#yoomina-fenrir .ym-stage{position:relative;width:100%;aspect-ratio:8/5;container-type:inline-size;overflow:hidden;isolation:isolate;background:#100e09;color:#fff}\n#yoomina-fenrir canvas{position:absolute;inset:0;width:100%;height:100%;display:block}\n#yoomina-fenrir .ym-quote,#yoomina-fenrir .ym-title{position:absolute;left:4%;right:4%;top:50%;transform:translateY(-50%);text-align:center;pointer-events:none;opacity:0;font-family:system-ui,\"Malgun Gothic\",\"Noto Sans KR\",sans-serif}\n#yoomina-fenrir .ym-quote{font-size:clamp(17px,4.7cqw,42px);font-weight:850;line-height:1.55;padding:.35em 0;color:#fff5d4;text-shadow:0 0 18px #bc8b28,0 3px 10px #060502}\n#yoomina-fenrir .ym-title{color:#fff6d7;text-shadow:0 2px 7px #080501,0 0 26px #d6a33b79}\n#yoomina-fenrir .ym-grade{font-size:clamp(8px,1.6cqw,16px);letter-spacing:.45em;padding-left:.45em;color:#e4b958}\n#yoomina-fenrir .ym-name{font-size:clamp(28px,8.5cqw,84px);font-weight:850;line-height:1.16;letter-spacing:.13em;padding-left:.13em;margin:1.6cqw 0 1.3cqw;color:#fffae9}\n#yoomina-fenrir .ym-line{width:53%;height:1px;margin:0 auto 1.5cqw;background:linear-gradient(90deg,transparent,#b38129,#fff5ce,#b38129,transparent);box-shadow:0 0 8px #d4982fac}\n#yoomina-fenrir .ym-sub{font-size:clamp(14px,4.2cqw,42px);font-weight:750;letter-spacing:.12em;padding-left:.12em;color:#f9e6a8}\n#yoomina-fenrir .ym-eng{font-size:clamp(8px,1.55cqw,15px);letter-spacing:.39em;padding-left:.39em;margin-top:1.5cqw;color:#d4b575}\n#yoomina-fenrir .ym-controls{margin:12px 0 6px}\n#yoomina-fenrir .ym-time{margin-left:auto;white-space:nowrap}\n", mount(shadow){

return (()=>{
'use strict';
const root=shadow.getElementById('yoomina-fenrir'),canvas=root.querySelector('canvas'),g=canvas.getContext('2d'),q=root.querySelector('.ym-quote'),title=root.querySelector('.ym-title'),seek=root.querySelector('.ym-seek'),play=root.querySelector('.ym-play'),again=root.querySelector('.ym-restart'),clock=root.querySelector('.ym-time');
const W=800,H=500,X=400,Y=250,D=7600,S=2,TAU=Math.PI*2,clamp=v=>Math.max(0,Math.min(1,v)),mix=(a,b,t)=>a+(b-a)*t;
function sm(a,b,t){const u=clamp((t-a)/(b-a));return u*u*(3-2*u)}
function alpha(a,fn){if(a<=0)return;g.save();g.globalAlpha*=clamp(a);fn();g.restore()}
function rng(seed){let n=seed|0;return()=>((n=Math.imul(n,1664525)+1013904223|0)>>>0)/4294967296}
const rand=rng(16472);
function radial(x,y,r,stops){const gr=g.createRadialGradient(x,y,0,x,y,r);for(const [p,c]of stops)gr.addColorStop(p,c);return gr}
function linear(x1,y1,x2,y2,stops){const gr=g.createLinearGradient(x1,y1,x2,y2);for(const [p,c]of stops)gr.addColorStop(p,c);return gr}
function path(points,c,w=1){if(points.length<2)return;g.beginPath();g.moveTo(...points[0]);for(let i=1;i<points.length;i++)g.lineTo(...points[i]);g.strokeStyle=c;g.lineWidth=w;g.stroke()}
function poly(points,c){if(points.length<3)return;g.beginPath();g.moveTo(...points[0]);for(let i=1;i<points.length;i++)g.lineTo(...points[i]);g.closePath();g.fillStyle=c;g.fill()}
function fill(c){g.fillStyle=c;g.fillRect(0,0,W,H)}
function bg(t){
 fill(radial(X,Y,510,[[0,'#2e2514'],[.5,'#17130e'],[1,'#070707']]));
 const opened=sm(2730,3370,t);
 alpha(opened*.6,()=>fill(radial(X,Y,520,[[0,'#453211'],[.5,'#1c1608'],[1,'#060605']])));
}
const embers=Array.from({length:100},()=>({f:rand(),dx:(rand()-.55)*150,dy:(rand()-.5)*145,life:.28+rand()*.85,size:.6+rand()*2.4,hot:rand(),spin:rand()*TAU}));
function fuse(t){
 const u=t-1670;if(u<0||u>1510)return;
 const p=clamp(u/720),x=mix(-55,855,p),y=250;
 const a=1-sm(810,1510,u);
 alpha(a,()=>{
  // A single horizontal cut; only the reached section burns.
  if(x>0){
   g.shadowColor='#ff9025';g.shadowBlur=16;
   const gr=linear(Math.max(0,x-480),y,x,y,[[0,'#80420022'],[.38,'#af5c16'],[.8,'#ffd265'],[1,'#fff6bd']]);
   path([[-20,y],[x,y]],gr,3.4);g.shadowBlur=0;
   path([[-20,y],[x,y]],'#ffecad',.95);
   alpha(.62,()=>path([[Math.max(0,x-250),y+3],[x,y+1]],'#e7a042',1.25));
  }
  // Hot leading spark and short licking fire along the slit.
  if(p<1&&x>=-40&&x<=850){
   g.fillStyle=radial(x,y,82,[[0,'#fff7cd'],[.1,'#ffe5a2b0'],[.32,'#f8a12255'],[1,'#e1790a00']]);g.fillRect(x-82,y-82,164,164);
   poly([[x-33,y],[x+1,y-3],[x+20,y],[x+1,y+3]],'#fffae9');
   for(let i=0;i<8;i++){
    const xx=x-i*14,hh=5+5*Math.sin(u*.024+i*2.4),yy=y+Math.sin(i*3.2+u*.012)*2;
    poly([[xx-14,yy],[xx+3,yy-hh],[xx+9,yy],[xx+2,yy+hh*.7]],i<3?'#ffcb48':'#cc7225');
   }
  }
 });
 for(const e of embers){
  const age=(u-(e.f*720))/1000;if(age<=0||age>e.life)continue;
  const life=age/e.life,op=(1-life)*sm(0,.065,age),sx=mix(-55,855,e.f),px=sx+e.dx*age,py=y+e.dy*age-24*age*age;
  alpha(op,()=>{g.save();g.translate(px,py);g.rotate(e.spin+age*2);g.fillStyle=e.hot>.58?'#ffe7a6':'#ec9c31';g.fillRect(-e.size*.45,-e.size*.45,e.size*2.9,e.size*.8);g.restore()});
 }
}
// Four claw scratches: asymmetric arcs, tapered tips, ripped soot-dark cores.
const claws=[
 {s:[455,-31],c:[384,135],e:[90,442],w:36,lag:0},
 {s:[581,-39],c:[464,174],e:[182,531],w:48,lag:20},
 {s:[710,-37],c:[601,207],e:[309,541],w:52,lag:39},
 {s:[827,1],c:[741,225],e:[454,499],w:33,lag:61}
].map((v,i)=>({...v,i,ruff:Array.from({length:45},()=>rand()-.5)}));
function center(c,t){const d=1-t;return [d*d*c.s[0]+2*d*t*c.c[0]+t*t*c.e[0],d*d*c.s[1]+2*d*t*c.c[1]+t*t*c.e[1]]}
function clawEdges(c,p,scale=1,from=0,to=p){
 const L=[],R=[],M=[],N=44,n=Math.max(2,Math.ceil(N*(to-from)));
 for(let i=0;i<=n;i++){
  const u=mix(from,to,i/n),pt=center(c,u),v=center(c,Math.min(1,u+.005)),v0=center(c,Math.max(0,u-.005)),dx=v[0]-v0[0],dy=v[1]-v0[1],l=Math.hypot(dx,dy)||1,nx=-dy/l,ny=dx/l;
  const width=c.w*Math.pow(Math.sin(Math.PI*u),.83)*scale;
  const tip=sm(0,.105,(p-u)+.001),r=c.ruff[Math.min(44,Math.floor(u*N))],lwidth=width*(.70+.37*r+.07*Math.sin(u*72))*tip,rwidth=width*(.35-.31*r+.05*Math.cos(u*95))*tip;
  L.push([pt[0]+nx*lwidth,pt[1]+ny*lwidth]);R.push([pt[0]-nx*rwidth,pt[1]-ny*rwidth]);M.push(pt);
 }return {L,R,M};
}
function scratches(t){
 const u=t-2510;if(u<0)return;
 const hold=1-sm(4110,4860,t),flare=sm(0,55,u)*(1-sm(100,330,u));
 // One short impact pulse, not repeated flashes.
 alpha(flare*.36,()=>fill(radial(X,Y,480,[[0,'#ffe3a0'],[.44,'#db8c2655'],[1,'#d2951000']])));
 for(const c of claws){
  const p=sm(c.lag,c.lag+205,u);if(p<=0)continue;
  const hit=sm(c.lag,c.lag+55,u)*(1-sm(c.lag+195,c.lag+520,u));
  for(const part of clawPieces(c,p,t)){
   const outer=clawEdges(c,p,1.17,part.from,part.to),ragged=clawEdges(c,p,1.38,part.from,part.to),core=clawEdges(c,p,.89,part.from,part.to);
   alpha(hold*part.k,()=>{
    const mid=center(c,(part.from+part.to)*.5);
    g.translate(mid[0]+part.dx,mid[1]+part.dy);g.rotate(part.rot);g.translate(-mid[0],-mid[1]);
    poly(ragged.L.concat(ragged.R.slice().reverse()),'#1a0f06');
    g.shadowColor='#ffae31';g.shadowBlur=8+hit*14;
    poly(outer.L.concat(outer.R.slice().reverse()),'#a85d19');g.shadowBlur=0;
    poly(core.L.concat(core.R.slice().reverse()),'#080704');
    path(outer.L,hit>.4?'#ffefb9':'#e1ae4b',1.25+hit*2.1);
    path(outer.R,'#d58326',1.2+hit);
    if(part.cutStart)path([outer.L[0],outer.R[0]],'#f6be57',1.65);
    if(part.cutEnd)path([outer.L.at(-1),outer.R.at(-1)],'#f6be57',1.65);
    if(p<.998&&part.to===p){
     const end=center(c,p),before=center(c,Math.max(0,p-.14));
     alpha(hit,()=>{
      g.fillStyle=radial(end[0],end[1],43,[[0,'#fff9d8'],[.15,'#ffdb85ad'],[.44,'#ff922b39'],[1,'#ff941600']]);
      g.fillRect(end[0]-43,end[1]-43,86,86);g.shadowColor='#ffb739';g.shadowBlur=12;path([before,end],'#fff2bc',3.2);g.shadowBlur=0;
      path(outer.L.slice(-8),'#fffbe4',2.8);
     });
    }
    alpha(hit*.82,()=>path(outer.L.slice(4,-4),'#fff1a1',1.8));
    if(part.to-part.from>.15){
     const streak=clawEdges(c,p,1.56,part.from,part.to);
     alpha(.31+hit*.35,()=>{path(streak.L.slice(3,Math.floor(streak.L.length*.47)),'#e5a749',.95);path(streak.R.slice(Math.floor(streak.R.length*.50),-3),'#ae641d',1.2)});
    }
   });
  }
 }
}
const debris=Array.from({length:106},()=>({
 claw:Math.floor(rand()*4),f:rand(),side:rand()<.5?-1:1,speed:130+rand()*300,
 along:-60+rand()*140,age:.23+rand()*.64,size:1.2+rand()*3.5,ang:rand()*TAU,hot:rand()
}));
function sparks(t){
 for(const e of debris){
  const c=claws[e.claw],age=(t-(2510+c.lag+205*e.f))/1000;if(age<=0||age>e.age)continue;
  const a=(1-age/e.age)*sm(0,.025,age),pt=center(c,e.f),next=center(c,Math.min(1,e.f+.01)),prev=center(c,Math.max(0,e.f-.01));
  const dx=next[0]-prev[0],dy=next[1]-prev[1],len=Math.hypot(dx,dy)||1,tx=dx/len,ty=dy/len;
  const vx=-ty*e.side*e.speed+tx*e.along,vy=tx*e.side*e.speed+ty*e.along;
  const x=pt[0]+age*vx,y=pt[1]+age*vy+25*age*age;
  alpha(a,()=>{
   if(e.hot>.30){
    const trail=0.027+e.size*.007;path([[x-vx*trail,y-vy*trail],[x,y]],e.hot>.75?'#fff1ad':'#ed9a36',e.size*.45);
   }else{
    g.save();g.translate(x,y);g.rotate(e.ang+age*5.2);poly([[-e.size,0],[e.size,-e.size*.38],[e.size*.4,e.size]],'#3b2510');path([[-e.size,0],[e.size,-e.size*.38]],'#eaa03c',.9);g.restore();
   }
  });
 }
}
// Two opposing, large curved sweeps. Each stroke travels along a projected arc.
const sweeps=[
 {t:3000,p:[[-126,49],[205,-28],[664,132],[890,476]],width:36,sign:1},
 {t:3470,p:[[922,468],[600,530],[188,285],[-113,36]],width:42,sign:-1}
];
function bezier(P,u){
 const v=1-u;return [v*v*v*P[0][0]+3*v*v*u*P[1][0]+3*v*u*u*P[2][0]+u*u*u*P[3][0],v*v*v*P[0][1]+3*v*v*u*P[1][1]+3*v*u*u*P[2][1]+u*u*u*P[3][1]];
}
// Intersection events are calculated from the actual claw and sweep paths.
function segmentCross(a,b,c,d){
 const r=[b[0]-a[0],b[1]-a[1]],s=[d[0]-c[0],d[1]-c[1]],q=[c[0]-a[0],c[1]-a[1]],cross=(i,j)=>i[0]*j[1]-i[1]*j[0],det=cross(r,s);
 if(Math.abs(det)<1e-8)return null;
 const u=cross(q,s)/det,v=cross(q,r)/det;return u>=0&&u<=1&&v>=0&&v<=1?[u,v]:null;
}
function invSmooth(p){let lo=0,hi=1;for(let i=0;i<18;i++){const m=(lo+hi)/2;if(m*m*(3-2*m)<p)lo=m;else hi=m}return (lo+hi)/2}
const clawCuts=claws.map(c=>{
 const n=60,events=[];
 for(const s of sweeps){
  let found=false;
  for(let i=0;i<n&&!found;i++)for(let j=0;j<n&&!found;j++){
   const h=segmentCross(center(c,i/n),center(c,(i+1)/n),bezier(s.p,j/n),bezier(s.p,(j+1)/n));if(!h)continue;
   const f=(i+h[0])/n,v=(j+h[1])/n,pt=center(c,f);
   if(f<.045||f>.965)continue;
   events.push({f,pt,t:s.t+360*invSmooth(v),dir:s.sign});found=true;
  }
 }
 return events.sort((a,b)=>a.f-b.f);
});
function clawPieces(c,p,t){
 const events=clawCuts[c.i].filter(e=>e.t<=t&&e.f<p);
 if(!events.length)return [{from:0,to:p,dx:0,dy:0,rot:0,cutStart:false,cutEnd:false,k:1}];
 const segments=[];let from=0;
 for(let i=0;i<=events.length;i++){
  const e=events[i],prior=events[i-1],gap=e?(.009+.044*sm(e.t,e.t+170,t)):0;
  const end=e?Math.max(from,e.f-gap):p;
  if(end-from>.004){
   const mid=(from+end)*.5;let dx=0,dy=0,rot=0;
   for(const cut of events){
    const k=sm(cut.t,cut.t+300,t),side=mid>cut.f?1:-1;
    dx+=cut.dir*side*15*k;dy+=side*12*k;rot+=side*cut.dir*.045*k;
   }
   // The beam pulse scatters the fractured markings outward and dissolves them.
   const blast=sm(4090,4710,t),pt=center(c,mid);
   dx+=(pt[0]-X)*blast*.17;dy+=(pt[1]-Y)*blast*.19;rot+=((c.i%2)?1:-1)*blast*.06;
   segments.push({from,to:end,dx,dy,rot,cutStart:!!prior,cutEnd:!!e,k:1-blast*.65});
  }
  if(e)from=Math.min(p,e.f+gap);
 }
 return segments;
}
function cutSparks(t){
 for(const cuts of clawCuts)for(const e of cuts){
  const age=(t-e.t)/1000;if(age<0||age>.39)continue;
  const a=(1-age/.39)*sm(0,.025,age);
  alpha(a,()=>{
   const r=18+age*65;g.fillStyle=radial(e.pt[0],e.pt[1],r,[[0,'#fff6bd'],[.2,'#ffbf5077'],[1,'#ed8b1000']]);g.fillRect(e.pt[0]-r,e.pt[1]-r,2*r,2*r);
   for(let i=0;i<9;i++){
    const an=i*2.399+e.f*9,vel=85+i*13,x=e.pt[0]+Math.cos(an)*vel*age,y=e.pt[1]+Math.sin(an)*vel*age;
    path([[x-Math.cos(an)*vel*.035,y-Math.sin(an)*vel*.035],[x,y]],i%2?'#ffeab0':'#e69836',1.4);
   }
  });
 }
}

function sweepPoint(s,u,offset=0){
 const a=bezier(s.p,u),b=bezier(s.p,Math.max(0,u-.004)),c=bezier(s.p,Math.min(1,u+.004)),dx=c[0]-b[0],dy=c[1]-b[1],len=Math.hypot(dx,dy)||1;
 return [a[0]-dy/len*offset,a[1]+dx/len*offset];
}
function arcPoints(s,from,to,offset=0){return Array.from({length:48},(_,i)=>sweepPoint(s,mix(from,to,i/47),offset))}
function crescent(s,start,end,scale=1){
 const outer=[],inner=[];
 for(let i=0;i<=52;i++){
  const u=i/52,f=mix(start,end,u);
  const w=s.width*scale*Math.pow(Math.sin(Math.PI*u),.58)*(.46+.54*u);
  outer.push(sweepPoint(s,f,s.sign*w*.32));inner.push(sweepPoint(s,f,-s.sign*w));
 }return outer.concat(inner.reverse());
}
const arcEmbers=Array.from({length:50},()=>({f:rand(),d:rand()<.5?-1:1,v:55+rand()*220,n:rand()*50,life:.25+rand()*.5,sz:1+rand()*2}));
function sweepSlash(s,t){
 const u=t-s.t;if(u<=0||u>790)return;
 const p=sm(0,360,u),start=sm(215,655,u)*.82,end=p,fade=1-sm(340,790,u);if(end<=start)return;
 const hot=sm(0,70,u)*(1-sm(290,680,u));
 alpha(fade,()=>{
  // Low, broad crescent underglow, plus the hard cutting edge.
  g.shadowColor='#e47416';g.shadowBlur=23;poly(crescent(s,start,end,2.3),'#a94b194f');g.shadowBlur=0;
  poly(crescent(s,start,end,1.56),'#da702659');
  g.shadowColor='#ff9b19';g.shadowBlur=15;poly(crescent(s,start,end,1),'#f69828');g.shadowBlur=0;
  poly(crescent(s,start,end,.5),'#ffce62');
  poly(crescent(s,start,end,.18),'#fff4ce');
  const fine=arcPoints(s,start,end);
  path(fine,'#fff9dd',2.0+hot*1.5);
  alpha(.53,()=>{path(arcPoints(s,start,end,-s.sign*32),'#ce6c24',2.4);path(arcPoints(s,start,end,s.sign*40),'#c894576c',3.1)});
  // Extra short white-hot flakes following the tip, giving the blade visible velocity.
  if(end<.998){
   for(let k=0;k<5;k++){
    const f=Math.max(start,end-k*.032),a=sweepPoint(s,f,-s.sign*(k*4)),b=sweepPoint(s,Math.max(start,f-.058),-s.sign*(k*2)),c=sweepPoint(s,f,-s.sign*(10+k*2));
    poly([b,a,c],'#fff2b7');
   }
   const v=sweepPoint(s,end);
   g.fillStyle=radial(v[0],v[1],83,[[0,'#fffce2bc'],[.28,'#ffcd5566'],[1,'#f0791900']]);g.fillRect(v[0]-83,v[1]-83,166,166);
  }
 });
 for(const e of arcEmbers){
  const age=(u-360*e.f)/1000;if(age<=0||age>e.life)continue;
  const pt=sweepPoint(s,e.f,e.d*e.n),far=sweepPoint(s,e.f,e.d*(e.n+e.v*age)),x=far[0]+(far[0]-pt[0])*.1,y=far[1]+(far[1]-pt[1])*.1+30*age*age;
  alpha((1-age/e.life)*sm(0,.035,age),()=>path([[mix(pt[0],x,.88),mix(pt[1],y,.88)],[x,y]],'#ffd67d',e.sz));
 }
}
// The beam is a layered, angled energy column with expanding elliptical shock fronts.
const beamOrigin=[278,281],beamTarget=[837,208],beamDx=beamTarget[0]-beamOrigin[0],beamDy=beamTarget[1]-beamOrigin[1],beamLength=Math.hypot(beamDx,beamDy),bx=beamDx/beamLength,by=beamDy/beamLength,bnx=-by,bny=bx;
const bp=(u,n=0)=>[beamOrigin[0]+beamDx*u+bnx*n,beamOrigin[1]+beamDy*u+bny*n];
const burstRand=rng(7184),rays=Array.from({length:38},()=>({ang:burstRand()*TAU,l:90+burstRand()*230,w:2+burstRand()*14,lag:burstRand()*100}));
const blastBits=Array.from({length:65},()=>({ang:burstRand()*TAU,vel:100+burstRand()*460,l:0.3+burstRand()*.65,sz:1+burstRand()*4,lag:burstRand()*150}));
function beamShape(p,wide,jagged){
 const L=[],R=[];
 const n=30;
 for(let i=0;i<=n;i++){
  const f=i/n,along=f*p;
  const w=wide*(.12+.74*f+.14*Math.sin(f*Math.PI))*(jagged?1+.10*Math.sin(f*66)+.075*Math.cos(f*97):1);
  L.push(bp(along,w));R.push(bp(along,-w));
 }
 return L.concat(R.reverse())
}
// Compression shells travel, widen, and disperse with the impulse.
// One pressure front: the only circular element in the final discharge.
function shockRing(u){
 if(u<0||u>715)return;
 const f=1-Math.pow(1-clamp(u/715),2.75),a=sm(0,42,u)*(1-sm(245,715,u)),c=beamOrigin;
 alpha(a,()=>{
  g.save();g.translate(...c);g.rotate(Math.atan2(by,bx));
  const ry=mix(34,295,f),rx=ry*.27;
  const aura=g.createRadialGradient(0,0,.63,0,0,1.19);
  aura.addColorStop(0,'#ffc84c00');aura.addColorStop(.55,'#eb8e2809');aura.addColorStop(.74,'#ffc55c55');aura.addColorStop(.84,'#fff5beb5');aura.addColorStop(.92,'#ffb83251');aura.addColorStop(1,'#ffb83200');
  g.save();g.scale(rx,ry);g.fillStyle=aura;g.fillRect(-1.19,-1.19,2.38,2.38);g.restore();
  g.shadowColor='#ff9f2e';g.shadowBlur=22;g.strokeStyle='#fba63b55';g.lineWidth=31*(1-f)+12;
  g.beginPath();g.ellipse(0,0,rx,ry,0,0,TAU);g.stroke();
  g.strokeStyle='#ffb837';g.lineWidth=17*(1-f)+2;g.stroke();g.shadowBlur=0;
  g.strokeStyle='#fff6c0';g.lineWidth=6.5*(1-f)+1.3;g.stroke();g.restore();
 });
}
const surgeRays=Array.from({length:24},()=>({f:burstRand(),off:(burstRand()-.5)*180,len:.08+burstRand()*.28,w:1+burstRand()*4}));
function beamBlast(t){
 const u=t-3970;if(u<0||u>1200)return;
 // Air compresses into one expanding ring just before the instantaneous beam.
 const p=sm(72,225,u),energy=sm(72,115,u)*(1-sm(235,550,u)),impact=sm(150,240,u)*(1-sm(350,770,u));
 const tx=beamTarget[0],ty=beamTarget[1];
 alpha(impact*.42,()=>fill(radial(600,246,650,[[0,'#ffe8a44d'],[.42,'#e98d2844'],[1,'#e58a1200']])));
 if(p>0&&energy>0)alpha(energy,()=>{
  // Discharge originates exactly at the single pressure ring's center.
  const [sx,sy]=beamOrigin,sourceR=62+34*sm(72,160,u);
  g.fillStyle=radial(sx,sy,sourceR,[[0,'#fffdf2'],[.16,'#fff5b8ca'],[.39,'#f9b74a60'],[1,'#f59d2800']]);
  g.fillRect(sx-sourceR,sy-sourceR,sourceR*2,sourceR*2);
  // The beam flares outwards from the same origin.
  const expansion=.72+.28*sm(100,240,u),tip=bp(p);
  g.shadowColor='#f28613';g.shadowBlur=29;poly(beamShape(p,107*expansion,true),'#db7e258e');g.shadowBlur=0;
  poly(beamShape(p,74*expansion,true),'#fba33a');
  poly(beamShape(p,46*expansion,false),'#ffdb77');
  g.shadowColor='#fff0a0';g.shadowBlur=17;poly(beamShape(p,24*expansion,false),'#fff9d5');g.shadowBlur=0;
  for(const z of surgeRays){
   const end=Math.min(p,z.f+.05+sm(100,250,u)*.18),from=Math.max(0,end-z.len);
   if(end<=from)continue;
   const a=bp(from,z.off*.67),b=bp(end,z.off);
   alpha(.65,()=>path([a,b],z.w>3?'#fff4b7':'#fbb74b',z.w*.7));
  }
  g.fillStyle=radial(tip[0],tip[1],95,[[0,'#fffef5'],[.22,'#fff1b9cf'],[.49,'#ffab385d'],[1,'#f49b2000']]);g.fillRect(tip[0]-95,tip[1]-95,190,190);
 });
 // The single wave stays readable across the beam, then immediately disperses.
 shockRing(u);
 if(impact>0)alpha(impact,()=>{
  const f=sm(180,500,u),r=mix(75,245,f);
  // Soft luminous impact and pointed force streaks, without a second circular ring.
  const halo=radial(tx,ty,r,[[0,'#fffdf1'],[.18,'#fff5b6d0'],[.42,'#ffba4b6e'],[.75,'#f394271c'],[1,'#fa932700']]);
  g.fillStyle=halo;g.fillRect(tx-r,ty-r,2*r,2*r);
  for(const ray of rays.slice(0,20)){
   const a=sm(150+ray.lag,235+ray.lag,u)*(1-sm(365+ray.lag,800,u)),l=ray.l*(.4+.6*f),cos=Math.cos(ray.ang),sin=Math.sin(ray.ang);
   if(a<=0)continue;
   const pt=(rr,o=0)=>[tx+cos*rr-sin*o,ty+sin*rr+cos*o];
   alpha(a,()=>poly([pt(16),pt(l*.38,ray.w*.53),pt(l),pt(l*.44,-ray.w*.3)],ray.w>9?'#ffc857':'#fff2ae'));
  }
 });
 for(const f of blastBits){
  const age=(u-160-f.lag)/1000;if(age<=0||age>=f.l)continue;
  const v=f.vel*age,x=tx+Math.cos(f.ang)*v,y=ty+Math.sin(f.ang)*v+18*age*age;
  alpha((1-age/f.l)*sm(0,.026,age),()=>path([[x-Math.cos(f.ang)*f.vel*.055,y-Math.sin(f.ang)*f.vel*.055],[x,y]],f.sz>3?'#fff2b7':'#ed9732',f.sz*.50));
 }
}

function render(t){
 g.setTransform(S,0,0,S,0,0);g.globalAlpha=1;g.shadowBlur=0;g.lineJoin='round';g.lineCap='round';
 bg(t);
 // The four marks strike almost together. Recoil decays immediately.
 const shock=t-2510,shake=shock>=0&&shock<430?Math.exp(-shock/105):0;
 g.save();g.translate(Math.sin(shock*.095)*10*shake,Math.cos(shock*.115)*7*shake);fuse(t);scratches(t);sparks(t);g.restore();
 for(const s of sweeps)sweepSlash(s,t);cutSparks(t);beamBlast(t);
 const a=sm(100,440,t)*(1-sm(1720,2220,t));q.style.opacity=String(a);
 const reveal=sm(1720,2260,t);q.style.clipPath=reveal===0?'none':'inset(-24px -24px -24px '+(reveal*100)+'%)';
 const name=sm(5110,5670,t);
 if(name>0){
  alpha(name*.65,()=>fill(radial(X,Y,430,[[0,'#71501e35'],[.45,'#21170822'],[1,'#08060500']])));
  alpha(name*.82,()=>fill(radial(X,Y,335,[[0,'#0c0904d4'],[.56,'#0c09047d'],[1,'#0c090400']])));
  for(let i=0;i<24;i++){
   const e=embers[i],x=e.f*W+(t-5110)*e.dx*.00006,y=(e.hot*.78+.1)*H-(t-5110)*.008;
   alpha(name*(.12+e.hot*.23),()=>{g.fillStyle='#bd8540';g.fillRect(x,y,e.size*.75,e.size*.45)});
  }
 }
 title.style.opacity=String(name);title.style.transform='translateY(-50%) scale('+mix(1.075,1,name)+')';
 seek.value=String(t);clock.textContent=(t/1000).toFixed(1)+' / 7.6초';
}
let pos=0,playing=false,start=0,raf=0,last=-999;
function stop(){playing=false;cancelAnimationFrame(raf);play.textContent='연출 재생'}
function tick(now){if(!playing)return;pos=Math.min(D,now-start);if(now-last>32||pos===D){render(pos);last=now}if(pos<D&&root.isConnected)raf=requestAnimationFrame(tick);else stop()}
function launch(reset=false){if(reset||pos===D)pos=0;cancelAnimationFrame(raf);playing=true;start=performance.now()-pos;last=-999;play.textContent='일시정지';raf=requestAnimationFrame(tick)}
play.addEventListener('click',()=>playing?stop():launch());again.addEventListener('click',()=>launch(true));seek.addEventListener('input',()=>{stop();pos=Number(seek.value);render(pos)});
render(650);seek.value='0';clock.textContent='0.0 / 7.6초';
return {render, dispose(){stop();}};
})();

  }},
  "first-wing": {duration:6600, rootId:"amy-first-wing", html:"<div id=\"amy-first-wing\">\n <div class=\"ay-stage\" aria-label=\"에이미 퍼스트윙 각성 연출\">\n  <canvas width=\"1600\" height=\"1000\" role=\"img\" aria-label=\"실을 좌측 하단으로 당기고 화면을 잘라내는 각성 연출\"></canvas>\n  <div class=\"ay-title\" aria-hidden=\"true\">\n   <div class=\"ay-grade\">ULTIMATE RARE</div>\n   <div class=\"ay-name\">에이미</div>\n   <div class=\"ay-line\"></div>\n   <div class=\"ay-sub\">퍼스트윙</div>\n   <div class=\"ay-eng\">FIRST WING</div>\n  </div>\n </div>\n <div class=\"viz-row ay-controls\">\n  <button class=\"btn btn-primary ay-play\" type=\"button\">연출 재생</button>\n  <button class=\"btn ay-restart\" type=\"button\">다시 재생</button>\n  <output class=\"text-small tabular-nums ay-time\">0.0 / 6.6초</output>\n </div>\n <label class=\"sr-only\" for=\"ay-seek\">연출 재생 위치</label>\n <input id=\"ay-seek\" class=\"form-range ay-seek\" type=\"range\" min=\"0\" max=\"6600\" step=\"10\" value=\"0\">\n</div>", css:"\n#amy-first-wing .ay-stage{position:relative;width:100%;aspect-ratio:8/5;container-type:inline-size;overflow:hidden;isolation:isolate;background:#100810;color:#fff}\n#amy-first-wing canvas{position:absolute;inset:0;width:100%;height:100%;display:block}\n#amy-first-wing .ay-title{position:absolute;left:4%;right:4%;top:50%;transform:translateY(-50%);text-align:center;pointer-events:none;opacity:0;font-family:system-ui,\"Malgun Gothic\",\"Noto Sans KR\",sans-serif;color:#fff1f7;text-shadow:0 2px 7px #100710,0 0 26px #ec7aab6b}\n#amy-first-wing .ay-grade{font-size:clamp(8px,1.6cqw,16px);letter-spacing:.45em;padding-left:.45em;color:#eeb2d5}\n#amy-first-wing .ay-name{font-size:clamp(28px,8.5cqw,84px);font-weight:850;line-height:1.16;letter-spacing:.15em;padding-left:.15em;margin:1.6cqw 0 1.3cqw;color:#fff7fb}\n#amy-first-wing .ay-line{width:53%;height:1px;margin:0 auto 1.5cqw;background:linear-gradient(90deg,transparent,#a64f88,#ffe0f5,#a64f88,transparent);box-shadow:0 0 8px #d96da8}\n#amy-first-wing .ay-sub{font-size:clamp(14px,4.2cqw,42px);font-weight:750;letter-spacing:.13em;padding-left:.13em;color:#f4d1e8}\n#amy-first-wing .ay-eng{font-size:clamp(8px,1.55cqw,15px);letter-spacing:.44em;padding-left:.44em;margin-top:1.5cqw;color:#d9a9c4}\n#amy-first-wing .ay-controls{margin:12px 0 6px}\n#amy-first-wing .ay-time{margin-left:auto;white-space:nowrap}\n", mount(shadow){

return (()=>{
'use strict';
const root=shadow.getElementById('amy-first-wing'),cv=root.querySelector('canvas'),ctx=cv.getContext('2d'),title=root.querySelector('.ay-title'),seek=root.querySelector('.ay-seek'),play=root.querySelector('.ay-play'),again=root.querySelector('.ay-restart'),clock=root.querySelector('.ay-time');
let g=ctx;
const W=800,H=500,S=2,X=400,Y=250,D=6600,TAU=2*Math.PI,clamp=v=>Math.max(0,Math.min(1,v)),mix=(a,b,t)=>a+(b-a)*t;
function sm(a,b,t){const u=clamp((t-a)/(b-a));return u*u*(3-2*u)}
function alpha(a,fn){if(a<=0)return;g.save();g.globalAlpha*=clamp(a);fn();g.restore()}
function rng(seed){let n=seed|0;return()=>((n=Math.imul(n,1664525)+1013904223|0)>>>0)/4294967296}
const rand=rng(50294);
function radial(x,y,r,stops){const gr=g.createRadialGradient(x,y,0,x,y,r);for(const [p,c]of stops)gr.addColorStop(p,c);return gr}
function line(x1,y1,x2,y2,color,w){g.beginPath();g.moveTo(x1,y1);g.lineTo(x2,y2);g.strokeStyle=color;g.lineWidth=w;g.stroke()}
function polygon(points){g.beginPath();g.moveTo(...points[0]);for(let i=1;i<points.length;i++)g.lineTo(...points[i]);g.closePath()}
function bg(t,final=false){
 g.fillStyle=radial(X,Y,530,final?[[0,'#291729'],[.51,'#140b17'],[1,'#060508']]:[[0,'#342033'],[.55,'#1a101d'],[1,'#08050a']]);g.fillRect(0,0,W,H);
}
function quote(t){
 const a=sm(90,440,t);alpha(a,()=>{
  g.font='800 36px "Malgun Gothic", "Noto Sans KR", system-ui, sans-serif';g.textAlign='center';g.textBaseline='middle';
  g.shadowColor='#a95b88';g.shadowBlur=12;g.fillStyle='#fff1f7';g.fillText('자, 뭐가 낚였나 봐야지?',X,Y);g.shadowBlur=0;
 });
}
// The original thread pattern is a gathered web. Tightening changes its geometry,
// rather than merely drawing a separate slash over it.
const ends=[[54,-38],[201,-25],[361,-25],[531,-28],[695,-30],[832,35],[833,140],[836,255],[833,379],[711,536],[540,530],[355,526],[182,528],[-30,433],[-38,163]];
const strings=ends.map(([x,y],i)=>({x,y,i,delay:i*32,bend:((i%2)?1:-1)*(19+rand()*29),k:rand(),ax:(rand()-.5)*36,ay:(rand()-.5)*26}));
function anchor(t){
 const p=sm(2030,2490,t),over=sm(2440,2490,t)*(1-sm(2490,2605,t));
 return [mix(425,63,p)-14*over,mix(217,428,p)+8*over];
}
function drawSilk(t){
 const a=anchor(t),pull=sm(2030,2490,t),quiver=sm(2470,2500,t)*(1-sm(2510,2730,t));
 for(const s of strings){
  const f=sm(750+s.delay,1310+s.delay,t);if(f<=0)continue;
  const ax=a[0]+s.ax*(1-pull*.93),ay=a[1]+s.ay*(1-pull*.93),x=mix(s.x,ax,f),y=mix(s.y,ay,f),dx=x-s.x,dy=y-s.y,l=Math.hypot(dx,dy)||1,nx=-dy/l,ny=dx/l;
  let slack=s.bend*(1-pull),jolt=Math.sin(t*.061+s.i*1.97)*quiver*10;
  const draw=()=>{g.beginPath();g.moveTo(s.x,s.y);g.bezierCurveTo(s.x+dx*.32+nx*(slack+jolt),s.y+dy*.32+ny*(slack+jolt),s.x+dx*.74-nx*(slack*.6+jolt*.4),s.y+dy*.74-ny*(slack*.6+jolt*.4),x,y)};
  alpha(.73+s.k*.20,()=>{
   draw();g.shadowColor='#f55aab';g.shadowBlur=7+pull*4;g.strokeStyle='#ba5a90';g.lineWidth=2.5;g.stroke();g.shadowBlur=0;
   draw();g.strokeStyle=pull>.73?'#ffe1f1':'#f3a7d1';g.lineWidth=.85+pull*.55;g.stroke();
  });
 }
 if(t>1650){
  const k=sm(1650,1940,t),r=13+9*pull;alpha(k*.7,()=>{
   g.fillStyle=radial(a[0],a[1],r,[[0,'#fff0f7'],[.29,'#ff99d8a0'],[1,'#ff62b400']]);g.fillRect(a[0]-r,a[1]-r,2*r,2*r)
  });
 }
 // Taut threads receive a light travelling pulse precisely as the knot is pulled.
 if(t>=2160&&t<=2720){
  const p=sm(2160,2630,t),a0=1-sm(2550,2720,t);
  alpha(a0,()=>{for(const s of strings){const x=mix(a[0],s.x,p),y=mix(a[1],s.y,p),x0=mix(a[0],s.x,Math.max(0,p-.075)),y0=mix(a[1],s.y,Math.max(0,p-.075));
   g.shadowColor='#ff7bbf';g.shadowBlur=6;line(x0,y0,x,y,'#fff0f9',1.7);g.shadowBlur=0;}});
 }
}
// Cutting lines define the actual polygons into which the scene is broken.
const cuts=[
 {a:[830,-25],b:[-30,483],at:2510},
 {a:[825,113],b:[-28,328],at:2565},
 {a:[571,-25],b:[93,535],at:2625},
 {a:[-35,40],b:[832,356],at:2685},
 {a:[387,-26],b:[308,528],at:2735},
 {a:[824,493],b:[-31,164],at:2800},
 {a:[-35,280],b:[830,81],at:2855},
 {a:[706,529],b:[185,-28],at:2910}
];
function cutLight(t){
 for(const c of cuts){
  const u=t-c.at;if(u<0)continue;
  const f=sm(0,155,u),a=sm(0,25,u)*(1-sm(170,560,u))*.84;
  if(a<=0)continue;
  const x=mix(c.a[0],c.b[0],f),y=mix(c.a[1],c.b[1],f);
  alpha(a,()=>{
   g.shadowColor='#f87fc0';g.shadowBlur=12;line(c.a[0],c.a[1],x,y,'#e779b6',3);g.shadowBlur=0;
   line(c.a[0],c.a[1],x,y,'#fff3fc',.83);
   if(f<.99){const xx=mix(c.a[0],c.b[0],Math.max(0,f-.11)),yy=mix(c.a[1],c.b[1],Math.max(0,f-.11));line(xx,yy,x,y,'#fffafd',2.2);}
  });
 }
}
function cutSide(p,c){return (c.b[0]-c.a[0])*(p[1]-c.a[1])-(c.b[1]-c.a[1])*(p[0]-c.a[0])}
function split(poly,c,sign){
 let out=[];for(let j=0;j<poly.length;j++){
  const a=poly[j],b=poly[(j+1)%poly.length],sa=cutSide(a,c)*sign,sb=cutSide(b,c)*sign,ia=sa>=-1e-6,ib=sb>=-1e-6;
  if(ia)out.push(a);
  if(ia!==ib){const f=sa/(sa-sb);out.push([mix(a[0],b[0],f),mix(a[1],b[1],f)])}
 }return out;
}
function area(p){let a=0;for(let i=0;i<p.length;i++){let j=(i+1)%p.length;a+=p[i][0]*p[j][1]-p[j][0]*p[i][1]}return Math.abs(a*.5)}
let polygons=[[[0,0],[W,0],[W,H],[0,H]]];
for(const c of cuts){polygons=polygons.flatMap(p=>[split(p,c,1),split(p,c,-1)].filter(p=>p.length>=3&&area(p)>.02))}
const pieces=polygons.map((p,i)=>{const x=p.reduce((a,v)=>a+v[0],0)/p.length,y=p.reduce((a,v)=>a+v[1],0)/p.length,dx=x-X,dy=y-Y,l=Math.hypot(dx,dy)||1;return {p,x,y,vx:dx/l*(65+rand()*158)-35,vy:dy/l*(60+rand()*145)+40,rot:(rand()-.5)*.7,k:.6+rand()*.8}});
const off=document.createElement('canvas');off.width=W*S;off.height=H*S;const og=off.getContext('2d');let cached=false;
function intact(t){bg(t);quote(t);drawSilk(t);cutLight(t)}
function shards(t){
 const u=t-3100;if(u<0||u>1260)return;
 if(!cached){
  const prev=g;g=og;g.setTransform(S,0,0,S,0,0);g.lineCap='round';g.lineJoin='round';g.globalAlpha=1;intact(3098);g=prev;cached=true;
 }
 const f=1-Math.pow(1-clamp(u/1260),2),fade=1-sm(510,1190,u);
 for(const s of pieces)alpha(fade,()=>{
  const xs=s.x+s.vx*f*s.k,ys=s.y+s.vy*f*s.k+40*f*f;
  g.translate(xs,ys);g.rotate(s.rot*f);g.translate(-s.x,-s.y);
  polygon(s.p);g.clip();g.drawImage(off,0,0,W,H);
  polygon(s.p);g.strokeStyle='#ffe3f5';g.lineWidth=1.6*(1-f)+.5;g.stroke();
 });
 // A brief fracture glint, not a repeated flash.
 const hit=sm(0,50,u)*(1-sm(100,360,u));
 alpha(hit*.45,()=>{g.fillStyle=radial(X,Y,570,[[0,'#fff0fa'],[.45,'#f597cc65'],[1,'#ec75be00']]);g.fillRect(0,0,W,H)});
}
const motes=Array.from({length:44},()=>({x:rand()*W,y:rand()*H,k:rand(),angle:rand()*TAU}));
function finalTraces(t){
 const p=sm(3740,4420,t);alpha(p*.55,()=>{
  // Delicate, short remnants of severed threads at the outer edges only.
  const marks=[[-40,45,156,117],[642,-20,823,105],[-20,442,165,367],[635,402,829,484]];
  for(const m of marks)line(...m,'#aa628e77',1.0);
  for(const m of motes){let a=(.12+.25*m.k)*p;alpha(a,()=>{g.fillStyle='#e4a4cb';const x=m.x+Math.cos(m.angle)*(t-3740)*.005,y=m.y-Math.sin(m.angle)*(t-3740)*.006;g.fillRect(x,y,1.3+m.k,1.0)})}
 });
}
function render(t){
 g=ctx;g.setTransform(S,0,0,S,0,0);g.globalAlpha=1;g.shadowBlur=0;g.lineCap='round';g.lineJoin='round';
 if(t<3100)intact(t);else{bg(t,true);finalTraces(t);shards(t)}
 const a=sm(3920,4450,t);title.style.opacity=String(a);title.style.transform='translateY(-50%) scale('+mix(1.06,1,a)+')';
 seek.value=String(t);clock.textContent=(t/1000).toFixed(1)+' / 6.6초';
}
let pos=0,playing=false,start=0,raf=0,last=-999;
function stop(){playing=false;cancelAnimationFrame(raf);play.textContent='연출 재생'}
function tick(now){if(!playing)return;pos=Math.min(D,now-start);if(now-last>32||pos===D){render(pos);last=now}if(pos<D&&root.isConnected)raf=requestAnimationFrame(tick);else stop()}
function launch(reset=false){if(reset||pos===D)pos=0;cancelAnimationFrame(raf);playing=true;start=performance.now()-pos;last=-999;play.textContent='일시정지';raf=requestAnimationFrame(tick)}
play.addEventListener('click',()=>playing?stop():launch());again.addEventListener('click',()=>launch(true));seek.addEventListener('input',()=>{stop();pos=Number(seek.value);render(pos)});
render(650);seek.value='0';clock.textContent='0.0 / 6.6초';
return {render, dispose(){stop();}};
})();

  }},
  "solar-codex": {duration:7000, rootId:"yuna-solar-codex", html:"<div id=\"yuna-solar-codex\">\n <div class=\"ys-stage\" aria-label=\"유나 스프링필드 솔라 코덱스 각성 연출\">\n  <canvas width=\"1600\" height=\"1000\" role=\"img\" aria-label=\"레일리 소환과 주황빛 태양 연출\"></canvas>\n  <div class=\"ys-quote\" aria-hidden=\"true\">날아라, 레일리!</div>\n  <div class=\"ys-rely\" aria-hidden=\"true\"><span>레일리</span><strong>소환 완료!</strong></div>\n  <div class=\"ys-title\" aria-hidden=\"true\">\n   <div class=\"ys-grade\">ULTIMATE RARE</div>\n   <div class=\"ys-name\">유나 스프링필드</div>\n   <div class=\"ys-line\"></div>\n   <div class=\"ys-sub\">솔라 코덱스</div>\n   <div class=\"ys-eng\">SOLAR CODEX</div>\n  </div>\n </div>\n <div class=\"viz-row ys-controls\">\n  <button class=\"btn btn-primary ys-play\" type=\"button\">연출 재생</button>\n  <button class=\"btn ys-restart\" type=\"button\">다시 재생</button>\n  <output class=\"text-small tabular-nums ys-time\">0.0 / 7.0초</output>\n </div>\n <label class=\"sr-only\" for=\"ys-seek\">연출 재생 위치</label>\n <input id=\"ys-seek\" class=\"form-range ys-seek\" type=\"range\" min=\"0\" max=\"7000\" step=\"10\" value=\"0\">\n</div>", css:"\n#yuna-solar-codex .ys-stage{position:relative;width:100%;aspect-ratio:8/5;container-type:inline-size;overflow:hidden;isolation:isolate;background:#130903;color:#fff}\n#yuna-solar-codex canvas{position:absolute;inset:0;width:100%;height:100%;display:block}\n#yuna-solar-codex .ys-quote,#yuna-solar-codex .ys-rely,#yuna-solar-codex .ys-title{position:absolute;left:4%;right:4%;transform:translateY(-50%);text-align:center;opacity:0;pointer-events:none;font-family:system-ui,\"Malgun Gothic\",\"Noto Sans KR\",sans-serif}\n#yuna-solar-codex .ys-quote{top:50%;font-size:clamp(17px,4.7cqw,42px);line-height:1.55;font-weight:850;color:#fff1db;text-shadow:0 0 15px #de8937,0 3px 10px #1b0902}\n#yuna-solar-codex .ys-rely{top:91%;color:#ffe0ab;text-shadow:0 0 14px #e88734,0 2px 8px #100703}\n#yuna-solar-codex .ys-rely span{display:block;font-size:clamp(10px,1.85cqw,18px);font-weight:600;letter-spacing:.20em;color:#f6ab59;margin-bottom:.6cqw}\n#yuna-solar-codex .ys-rely strong{display:block;font-size:clamp(16px,3.6cqw,34px);font-weight:750;font-style:italic;line-height:1.35;color:#ffe4b3}\n#yuna-solar-codex .ys-title{top:50%;color:#fff1d7;text-shadow:0 2px 7px #1b0a02,0 0 26px #dc7c286f}\n#yuna-solar-codex .ys-grade{font-size:clamp(8px,1.6cqw,16px);letter-spacing:.43em;padding-left:.43em;color:#ffc479}\n#yuna-solar-codex .ys-name{font-size:clamp(22px,6.7cqw,66px);font-weight:850;line-height:1.15;letter-spacing:.07em;padding-left:.07em;margin:1.5cqw 0 1.25cqw;color:#fff7e6}\n#yuna-solar-codex .ys-line{width:63%;height:1px;margin:0 auto 1.4cqw;background:linear-gradient(90deg,transparent,#c4782d,#ffe9c1,#c4782d,transparent);box-shadow:0 0 8px #e58e32}\n#yuna-solar-codex .ys-sub{font-size:clamp(14px,4.05cqw,40px);font-weight:750;letter-spacing:.12em;padding-left:.12em;color:#ffe0ac}\n#yuna-solar-codex .ys-eng{font-size:clamp(8px,1.55cqw,15px);letter-spacing:.43em;padding-left:.43em;margin-top:1.4cqw;color:#e6b276}\n#yuna-solar-codex .ys-controls{margin:12px 0 6px}\n#yuna-solar-codex .ys-time{margin-left:auto;white-space:nowrap}\n", mount(shadow){

return (()=>{
'use strict';
const root=shadow.getElementById('yuna-solar-codex'),cv=root.querySelector('canvas'),g=cv.getContext('2d'),quote=root.querySelector('.ys-quote'),reply=root.querySelector('.ys-rely'),title=root.querySelector('.ys-title'),seek=root.querySelector('.ys-seek'),play=root.querySelector('.ys-play'),again=root.querySelector('.ys-restart'),clock=root.querySelector('.ys-time');
const W=800,H=500,X=400,Y=250,S=2,D=7000,TAU=2*Math.PI,clamp=v=>Math.max(0,Math.min(1,v)),mix=(a,b,t)=>a+(b-a)*t;
function sm(a,b,t){const u=clamp((t-a)/(b-a));return u*u*(3-2*u)}
function alpha(a,fn){if(a<=0)return;g.save();g.globalAlpha*=clamp(a);fn();g.restore()}
function rng(seed){let n=seed|0;return()=>((n=Math.imul(n,1664525)+1013904223|0)>>>0)/4294967296}
const rand=rng(78261);
function radial(x,y,r,stops){const q=g.createRadialGradient(x,y,0,x,y,r);for(const [p,c]of stops)q.addColorStop(p,c);return q}
function linear(x1,y1,x2,y2,stops){const q=g.createLinearGradient(x1,y1,x2,y2);for(const [p,c]of stops)q.addColorStop(p,c);return q}
function fill(c){g.fillStyle=c;g.fillRect(0,0,W,H)}
function poly(p,c,stroke,w=1){g.beginPath();g.moveTo(...p[0]);for(let i=1;i<p.length;i++)g.lineTo(...p[i]);g.closePath();if(c){g.fillStyle=c;g.fill()}if(stroke){g.lineWidth=w;g.strokeStyle=stroke;g.stroke()}}
function path(p,c,w=1){g.beginPath();g.moveTo(...p[0]);for(let i=1;i<p.length;i++)g.lineTo(...p[i]);g.lineWidth=w;g.strokeStyle=c;g.stroke()}
function ring(r,c,w=1,start=0,end=TAU){g.beginPath();g.arc(0,0,r,start,end);g.strokeStyle=c;g.lineWidth=w;g.stroke()}
function halo(x,y,r,stops){g.fillStyle=radial(x,y,r,stops);g.fillRect(x-r,y-r,2*r,2*r)}
const feathers=Array.from({length:46},()=>({x:rand()*W,y:rand()*H,s:.7+rand()*2.1,v:13+rand()*33,phi:rand()*TAU}));
function bg(t){
 fill(radial(X,Y,540,[[0,'#48230f'],[.43,'#24120a'],[1,'#080504']]));
 const a=sm(1750,2370,t)*(1-sm(3970,4430,t));
 alpha(a*.7,()=>halo(X,198,280,[[0,'#e7a0414a'],[.38,'#a6582435'],[1,'#a54e1a00']]));
 const b=sm(4610,5230,t);alpha(b*.85,()=>fill(radial(X,166,540,[[0,'#3b220d'],[.55,'#1b0e08'],[1,'#080503']])));
 for(const e of feathers){
  const a=sm(1100,2000,t)*(.20+.45*sm(1800,2650,t));
  const yy=((e.y-(t-1100)*e.v*.00061)%H+H)%H,xx=e.x+Math.sin(t*.0018+e.phi)*11;
  alpha(a*(.20+.45*e.s/3),()=>{g.fillStyle=e.s>1.9?'#ffc45e':'#d9832b';g.fillRect(xx,yy,e.s*.7,e.s*.9)});
 }
}
function magicCircle(t){
 const a=sm(980,1670,t)*(1-sm(4770,5190,t));if(a<=0)return;
 const p=sm(980,1670,t),v=(t-980)*.00047;
 alpha(a,()=>{
  g.translate(X,247);g.scale(mix(.88,1,p),mix(.88,1,p));
  // Rings and hexagram turn clockwise as one concentric structure.
  g.save();g.rotate(v);g.shadowColor='#ff8b3d';g.shadowBlur=8;
  ring(193,'#c87b416d',1.05);ring(184,'#f3aa658f',1.35);ring(169,'#f5a24b91',1.05);ring(151,'#c9844870',.85);
  for(let i=0;i<8;i++){
   const z=i*TAU/8;ring(181,'#ffc185',2.7,z+.05,z+.60);
  }
  g.shadowBlur=0;
  for(let i=0;i<24;i++){
   const ang=i*TAU/24;g.save();g.rotate(ang);
   if(i%4===0)poly([[0,-179],[4,-175],[0,-171],[-4,-175]],null,'#ffc17a',1.05);
   else if(i%4===2){path([[-3,-178],[3,-172]],'#f5ae68',1.15);path([[3,-178],[-3,-172]],'#f5ae68',1.15)}
   else path([[-1,-175],[1,-175]],'#e99b56',2.1);
   g.restore();
  }
  for(let i=0;i<48;i++){
   const q=i*TAU/48,c=Math.cos(q),s=Math.sin(q);
   path([[c*145,s*145],[c*147,s*147]],'#e3a06075',.85);
  }
  const mark=(r,q)=>[Math.cos(q)*r,Math.sin(q)*r];
  for(const off of [0,Math.PI])poly(Array.from({length:3},(_,i)=>mark(160,-Math.PI/2+off+i*TAU/3)),null,'#ee9c529b',1.3);
  ring(101,'#f2a65cae',1.45);ring(91,'#e79b5366',.85);
  g.restore();
  // The independent central four-point star rotates counter-clockwise.
  g.save();g.rotate(-v*1.55);
  ring(44,'#eba0609b',1.2);ring(31,'#f1b16c6e',.9);
  const star=Array.from({length:8},(_,i)=>mark(i%2===0?77:24,-Math.PI/2+i*TAU/8));
  poly(star,null,'#ffbc77',1.5);
  g.restore();
 });
}
function shape(fillColor,draw,stroke=null,w=1){
 g.beginPath();draw(g);g.closePath();g.fillStyle=fillColor;g.fill();if(stroke){g.strokeStyle=stroke;g.lineWidth=w;g.stroke()}
}
// Lightweight vector phoenix with separate left/right wings and articulated feather fans.
function wing(t,side){
 const phase=side===1?.68:0.0;
 const flap=.20*Math.sin((t-2000)*.0061+phase)+.055*Math.sin(t*.0108+side*1.5)+.035*Math.sin(t*.0037+side);
 g.save();g.scale(side,1);g.rotate(flap);
 const grad=linear(0,16,-184,-83,[[0,'#e97525'],[.43,'#f6a144'],[.80,'#ffd67e'],[1,'#fff2ba']]);
 g.shadowColor='#ff853b';g.shadowBlur=13;
 shape(grad,c=>{
  c.moveTo(-6,8);
  c.bezierCurveTo(-43,-35,-95,-79,-192,-75);
  c.bezierCurveTo(-177,-61,-159,-47,-144,-41);
  c.quadraticCurveTo(-161,-43,-177,-36);c.quadraticCurveTo(-152,-21,-126,-17);
  c.quadraticCurveTo(-145,-14,-151,-7);c.quadraticCurveTo(-126,3,-104,4);
  c.quadraticCurveTo(-116,10,-118,16);c.quadraticCurveTo(-99,23,-77,18);
  c.quadraticCurveTo(-91,29,-89,35);c.quadraticCurveTo(-52,32,-28,17);
  c.quadraticCurveTo(-17,16,-6,8);
 },'#ffd994',1.1);
 g.shadowBlur=0;
 // Long feather blades fan naturally and their tips flutter independently.
 for(let i=0;i<6;i++){
  const a=i/5,base=[-9-18*a,3+10*a],ex=-187+94*a,ey=-74+111*a+3.8*Math.sin(t*.009+i*.91+side);
  const grad=linear(base[0],base[1],ex,ey,[[0,'#c95d1f99'],[.50,'#ffbf60aa'],[1,'#fff3c6']]);
  shape(grad,c=>{c.moveTo(...base);c.quadraticCurveTo(-70+17*a,-38+27*a,ex,ey);c.quadraticCurveTo(ex+18,ey+17,-48+15*a,11+15*a);c.quadraticCurveTo(-24,18,...base)});
  path([base,[-65+24*a,-18+24*a],[ex,ey]],'#ffe0a070',.8);
 }
 shape('#ed822737',c=>{c.moveTo(-12,9);c.quadraticCurveTo(-38,-26,-98,-44);c.quadraticCurveTo(-53,-6,-29,22);c.lineTo(-12,9)});
 g.restore();
}
// Reilly flies from the near side of the ring, around its left flank and past the top.
const flightCurves=[
 [[502,274],[477,333],[349,340],[270,299]],
 [[270,299],[195,263],[187,207],[230,148]],
 [[230,148],[277,84],[365,50],[434,48]],
 [[434,48],[573,37],[730,1],[876,-72]]
];
function fBezier(P,u){const v=1-u;return [v*v*v*P[0][0]+3*v*v*u*P[1][0]+3*v*u*u*P[2][0]+u*u*u*P[3][0],v*v*v*P[0][1]+3*v*v*u*P[1][1]+3*v*u*u*P[2][1]+u*u*u*P[3][1]]}
const flight=[];
for(let i=0;i<flightCurves.length;i++)for(let j=0;j<38;j++)flight.push(fBezier(flightCurves[i],j/38));
flight.push(flightCurves[3][3]);const length=[0];
for(let i=1;i<flight.length;i++)length[i]=length[i-1]+Math.hypot(flight[i][0]-flight[i-1][0],flight[i][1]-flight[i-1][1]);
const total=length.at(-1);
function flightPoint(p){
 const x=clamp(p)*total;let i=length.findIndex(l=>l>=x);if(i<=0)return flight[0];
 const u=(x-length[i-1])/(length[i]-length[i-1]);return [mix(flight[i-1][0],flight[i][0],u),mix(flight[i-1][1],flight[i][1],u)];
}
function flightProgress(t){return sm(1810,4070,t)}
function flightTrail(t){
 const p=flightProgress(t),fade=sm(1810,1970,t)*(1-sm(4020,4410,t));if(p<=0||fade<=0)return;
 const from=Math.max(0,p-.73),pts=Array.from({length:83},(_,i)=>flightPoint(mix(from,p,i/82)));
 alpha(fade,()=>{
  // One continuous trail, with no seams between sampled segments.
  g.shadowColor='#f18b35';g.shadowBlur=11;path(pts,'#a950227e',19);g.shadowBlur=0;
  path(pts,'#ef8741',10.8);path(pts,'#ffb76e',6.3);path(pts,'#fff1d9',2.5);
 });
}
function phoenix(t){
 const a=sm(1750,2040,t)*(1-sm(3900,4070,t));if(a<=0)return;
 const p=flightProgress(t),[x,y]=flightPoint(p),prev=flightPoint(Math.max(0,p-.005)),next=flightPoint(Math.min(1,p+.005));
 const heading=Math.atan2(next[1]-prev[1],next[0]-prev[0])+Math.PI/2,scale=mix(.28,.43,sm(1750,2050,t));
 alpha(a,()=>{
  halo(x,y,104,[[0,'#fff1b12d'],[.44,'#e48b3331'],[1,'#f0801900']]);
  g.translate(x,y);g.rotate(heading);g.scale(scale,scale);
  wing(t,1);wing(t,-1);
  const body=linear(0,-49,0,76,[[0,'#fff4cd'],[.36,'#ffc96b'],[1,'#e97629']]);
  for(let i=-2;i<=2;i++){
   const ss=i*8,endx=i*21+Math.sin(t*.008+i*.8)*3;
   shape(i===0?'#ffdb86':'#f69b40',c=>{c.moveTo(ss,21);c.quadraticCurveTo(endx*.55,56,endx,92-Math.abs(i)*12);c.quadraticCurveTo(endx+4,73,ss+6,22);c.closePath()});
  }
  g.shadowColor='#ff8b36';g.shadowBlur=12;
  shape(body,c=>{c.moveTo(0,-52);c.quadraticCurveTo(10,-43,10,-32);c.lineTo(25,-19);c.lineTo(11,-11);c.bezierCurveTo(19,-1,19,17,8,33);c.lineTo(0,52);c.lineTo(-8,33);c.bezierCurveTo(-19,17,-19,-1,-11,-11);c.lineTo(-16,-23);c.quadraticCurveTo(-13,-35,-4,-35);c.closePath()},'#ffe4a8',1.15);g.shadowBlur=0;
  poly([[0,-44],[18,-22],[10,-20]],'#fff2c6');
  poly([[7,-29],[10,-27],[7,-25]],'#783919');
  path([[-9,-4],[0,12],[10,-4]],'#fff2bd90',1.1);
 });
}
function sun(t){
 const a=sm(3990,4500,t)*(1-sm(4770,5190,t));if(a<=0)return;
 const cx=X,cy=247,r=60,turn=(t-3990)*.00062;
 alpha(a,()=>{
  halo(cx,cy,196,[[0,'#ffb34e66'],[.40,'#ed792e43'],[1,'#e4711700']]);
  g.translate(cx,cy);const k=mix(.15,1,sm(3990,4500,t));g.scale(k,k);
  // Alternating long / short triangular rays, rotating as one corona.
  g.save();g.rotate(turn);
  for(let i=0;i<24;i++){
   const long=i%2===0,tip=long?121:90,w=long?8.1:6.3;
   g.save();g.rotate(i*TAU/24);
   poly([[-w,-65],[0,-tip],[w,-65]],long?'#ffb45d':'#ef812c','#ffd39a8c',.6);
   g.restore();
  }
  g.restore();
  g.shadowColor='#fa902f';g.shadowBlur=16;
  g.beginPath();g.arc(0,0,r,0,TAU);g.fillStyle=radial(-14,-17,83,[[0,'#ffe2a0'],[.45,'#ffab4d'],[.78,'#f98a2c'],[1,'#dd5e1e']]);g.fill();
  g.strokeStyle='#ffd08b';g.lineWidth=1.45;g.stroke();g.shadowBlur=0;
  ring(53,'#ffe3ad62',.75);
 });
}
function flash(t){
 const a=sm(4800,4970,t)*(1-sm(5000,5360,t));if(a<=0)return;
 alpha(a*.56,()=>{halo(X,247,535,[[0,'#fff4ce'],[.34,'#ffc86b80'],[1,'#ffad3500']])});
 const b=sm(4800,4970,t)*(1-sm(5000,5360,t));alpha(b,()=>{g.translate(X,247);ring(mix(24,250,sm(4800,5360,t)),'#ffdd8990',1.8)});
}
function render(t){
 g.setTransform(S,0,0,S,0,0);g.globalAlpha=1;g.shadowBlur=0;g.lineCap='round';g.lineJoin='round';
 bg(t);magicCircle(t);flightTrail(t);phoenix(t);sun(t);flash(t);
 quote.style.opacity=String(sm(80,430,t)*(1-sm(1530,1870,t)));
 reply.style.opacity=String(sm(2290,2650,t)*(1-sm(3770,4070,t)));
 const a=sm(5220,5700,t);title.style.opacity=String(a);title.style.transform='translateY(-50%) scale('+mix(1.055,1,a)+')';
 seek.value=String(t);clock.textContent=(t/1000).toFixed(1)+' / 7.0초';
}
let pos=0,playing=false,start=0,raf=0,last=-999;
function stop(){playing=false;cancelAnimationFrame(raf);play.textContent='연출 재생'}
function tick(now){if(!playing)return;pos=Math.min(D,now-start);if(now-last>32||pos===D){render(pos);last=now}if(pos<D&&root.isConnected)raf=requestAnimationFrame(tick);else stop()}
function launch(reset=false){if(reset||pos===D)pos=0;cancelAnimationFrame(raf);playing=true;start=performance.now()-pos;last=-999;play.textContent='일시정지';raf=requestAnimationFrame(tick)}
play.addEventListener('click',()=>playing?stop():launch());again.addEventListener('click',()=>launch(true));seek.addEventListener('input',()=>{stop();pos=Number(seek.value);render(pos)});
render(650);seek.value='0';clock.textContent='0.0 / 7.0초';
return {render, dispose(){stop();}};
})();

  }},
  "chancellor": {duration:9600, rootId:"regina-chancellor", html:"<div id=\"regina-chancellor\">\n <div class=\"rg-stage\" aria-label=\"레지나 맥크레디 종신 학회장 각성 연출\">\n  <canvas width=\"1600\" height=\"1000\" role=\"img\" aria-label=\"시계의 시간이 흐르고 얼어붙으며 산산조각 나는 연출\"></canvas>\n  <div class=\"rg-quote\" aria-hidden=\"true\"><span>우리는 무지한 자들의</span><span>이정표가 되리니.</span></div>\n  <div class=\"rg-title\" aria-hidden=\"true\">\n   <div class=\"rg-grade\">ULTIMATE RARE</div>\n   <div class=\"rg-name\">레지나 맥크레디</div>\n   <div class=\"rg-line\"></div>\n   <div class=\"rg-sub\">종신 학회장</div>\n   <div class=\"rg-eng\">REGINA MACCREADY</div>\n  </div>\n </div>\n <div class=\"viz-row rg-controls\">\n  <button class=\"btn btn-primary rg-play\" type=\"button\">연출 재생</button>\n  <button class=\"btn rg-restart\" type=\"button\">다시 재생</button>\n  <output class=\"text-small tabular-nums rg-time\">0.0 / 9.6초</output>\n </div>\n <label class=\"sr-only\" for=\"rg-seek\">연출 재생 위치</label>\n <input id=\"rg-seek\" class=\"form-range rg-seek\" type=\"range\" min=\"0\" max=\"9600\" step=\"10\" value=\"0\">\n</div>", css:"\n#regina-chancellor .rg-stage{position:relative;width:100%;aspect-ratio:8/5;container-type:inline-size;overflow:hidden;isolation:isolate;background:#08111b;color:#fff}\n#regina-chancellor canvas{position:absolute;inset:0;width:100%;height:100%;display:block}\n#regina-chancellor .rg-quote,#regina-chancellor .rg-title{position:absolute;left:4%;right:4%;top:50%;transform:translateY(-50%);text-align:center;opacity:0;pointer-events:none;font-family:system-ui,\"Malgun Gothic\",\"Noto Sans KR\",sans-serif}\n#regina-chancellor .rg-quote{font-size:clamp(17px,4.5cqw,40px);font-weight:800;line-height:1.65;color:#e7f7ff;text-shadow:0 0 16px #669fce,0 3px 10px #040b15}\n#regina-chancellor .rg-quote span{display:block}\n#regina-chancellor .rg-title{color:#effaff;text-shadow:0 2px 7px #06111c,0 0 24px #92d1e955}\n#regina-chancellor .rg-grade{font-size:clamp(8px,1.6cqw,16px);letter-spacing:.45em;padding-left:.45em;color:#acd4eb}\n#regina-chancellor .rg-name{font-size:clamp(22px,6.6cqw,66px);font-weight:850;line-height:1.16;letter-spacing:.08em;padding-left:.08em;margin:1.5cqw 0 1.2cqw;color:#f5fcff}\n#regina-chancellor .rg-line{width:63%;height:1px;margin:0 auto 1.4cqw;background:linear-gradient(90deg,transparent,#70a2cb,#f3fcff,#70a2cb,transparent);box-shadow:0 0 8px #83bbdc}\n#regina-chancellor .rg-sub{font-size:clamp(14px,4.1cqw,40px);font-weight:750;letter-spacing:.13em;padding-left:.13em;color:#d5f0ff}\n#regina-chancellor .rg-eng{font-size:clamp(7px,1.5cqw,14px);letter-spacing:.32em;padding-left:.32em;margin-top:1.4cqw;color:#b8d6ea}\n#regina-chancellor .rg-controls{margin:12px 0 6px}\n#regina-chancellor .rg-time{margin-left:auto;white-space:nowrap}\n", mount(shadow){

return (()=>{
'use strict';
const root=shadow.getElementById('regina-chancellor'),cv=root.querySelector('canvas'),ctx=cv.getContext('2d'),q=root.querySelector('.rg-quote'),title=root.querySelector('.rg-title'),seek=root.querySelector('.rg-seek'),play=root.querySelector('.rg-play'),again=root.querySelector('.rg-restart'),clock=root.querySelector('.rg-time');
let g=ctx;
const W=800,H=500,X=400,Y=250,S=2,D=9600,TAU=2*Math.PI,clamp=v=>Math.max(0,Math.min(1,v)),mix=(a,b,t)=>a+(b-a)*t;
function sm(a,b,t){const u=clamp((t-a)/(b-a));return u*u*(3-2*u)}
function alpha(a,fn){if(a<=0)return;g.save();g.globalAlpha*=clamp(a);fn();g.restore()}
function rng(seed){let n=seed|0;return()=>((n=Math.imul(n,1664525)+1013904223|0)>>>0)/4294967296}
const rand=rng(58129);
function radial(x,y,r,stops){const q=g.createRadialGradient(x,y,0,x,y,r);for(const [p,c]of stops)q.addColorStop(p,c);return q}
function path(p,c,w=1){if(p.length<2)return;g.beginPath();g.moveTo(...p[0]);for(let i=1;i<p.length;i++)g.lineTo(...p[i]);g.strokeStyle=c;g.lineWidth=w;g.stroke()}
function polygon(p,c,stroke,w=1){g.beginPath();g.moveTo(...p[0]);for(let i=1;i<p.length;i++)g.lineTo(...p[i]);g.closePath();if(c){g.fillStyle=c;g.fill()}if(stroke){g.strokeStyle=stroke;g.lineWidth=w;g.stroke()}}
function circle(x,y,r,fill,stroke,w=1){g.beginPath();g.arc(x,y,r,0,TAU);if(fill){g.fillStyle=fill;g.fill()}if(stroke){g.strokeStyle=stroke;g.lineWidth=w;g.stroke()}}
function bg(t){
 const cold=sm(5545,7110,t);
 g.fillStyle=radial(X,Y,540,[[0,'#213d50'],[.47,'#10222f'],[1,'#050a12']]);g.fillRect(0,0,W,H);
 alpha(cold*.6,()=>{g.fillStyle=radial(X,Y,510,[[0,'#426e86'],[.45,'#192f43'],[1,'#060d18']]);g.fillRect(0,0,W,H)});
}
function star(x,y,r,a){
 alpha(a,()=>{
  const pts=[];for(let i=0;i<8;i++){const th=-Math.PI/2+i*TAU/8,rr=i%2?r*.11:r;pts.push([x+Math.cos(th)*rr,y+Math.sin(th)*rr]);}
  g.shadowColor='#46a4ff';g.shadowBlur=18;polygon(pts,'#a4e0ff');g.shadowBlur=0;
  g.fillStyle=radial(x,y,r*1.8,[[0,'#e7f8ffdc'],[.19,'#65b4ff90'],[.48,'#399af53b'],[1,'#2e8af600']]);g.fillRect(x-r*1.8,y-r*1.8,r*3.6,r*3.6);
  circle(x,y,2.4,'#e8faff');
 });
}
// Frost appears from the edges and grows inwards as the third tick completes.
const crystals=Array.from({length:30},(_,i)=>{
 const ang=i*TAU/30+(rand()-.5)*.11,r=151-rand()*7;
 return {ang,r,len:28+rand()*74,side:rand()<.5?-1:1,delay:rand()*.32,branches:3+Math.floor(rand()*3)};
});
const icePts=Array.from({length:145},()=>({ang:rand()*TAU,r:Math.sqrt(rand())*148,size:rand()*2.5+.4,k:rand()}));
function frost(f){
 if(f<=0)return;
 g.save();g.beginPath();g.arc(0,0,153,0,TAU);g.clip();
 const icy=radial(0,0,160,[[0,'#a2d9f000'],[.36,'#9fcde21c'],[.73,'#93d5f25c'],[1,'#d3f2ffc0']]);
 alpha(f*.8,()=>circle(0,0,154,icy));
 for(const c of crystals){
  const p=sm(c.delay,Math.min(1,c.delay+.66),f);if(p<=0)continue;
  const nx=Math.cos(c.ang),ny=Math.sin(c.ang),tx=-ny,ty=nx;
  const x=nx*c.r,y=ny*c.r,l=c.len*p;
  const points=[[x,y],[x-nx*l*.37+tx*c.side*4,y-ny*l*.37+ty*c.side*4],[x-nx*l,y-ny*l]];
  alpha(.61*p,()=>{
   path(points,'#d9f4ff',1.05);
   for(let j=1;j<=c.branches;j++){
    const k=j/(c.branches+1),base=[x-nx*l*k,y-ny*l*k],long=(1-k)*l*.32;
    path([base,[base[0]-nx*long+tx*long*.68,base[1]-ny*long+ty*long*.68]],'#b7e6f7',.7);
    path([base,[base[0]-nx*long-tx*long*.68,base[1]-ny*long-ty*long*.68]],'#e1f7ff',.7);
   }
  });
 }
 for(const v of icePts)alpha(f*(v.k*.35+.12),()=>{circle(Math.cos(v.ang)*v.r,Math.sin(v.ang)*v.r,v.size,'#c6edff')});
 // Fine stress cracks spread across the face as the freezing completes.
 const a=sm(.69,1,f);
 alpha(a*.82,()=>{
  for(let i=0;i<8;i++){
   const th=i*TAU/8+.18*Math.sin(i*1.8),cs=Math.cos(th),sn=Math.sin(th),l=149*a;
   path([[0,0],[cs*l*.25+sn*6,sn*l*.25-cs*6],[cs*l*.52-sn*8,sn*l*.52+cs*8],[cs*l*.77+sn*5,sn*l*.77-cs*5],[cs*l,sn*l]],'#e6f7ff',.9);
  }
 });
 g.restore();
}
function clockFace(t,includeStars=true){
 const a=sm(1860,2420,t);if(a<=0)return;
 const f=sm(5545,7110,t);
 alpha(a,()=>{
  g.translate(X,Y);const k=mix(.88,1,a);g.scale(k,k);
  circle(0,0,225,radial(0,0,225,[[0,'#87d8fa1c'],[.69,'#73bfd61d'],[1,'#73bfd600']]));
  // A crisp metallic, analogue clock face.
  g.shadowColor='#6dc2e4';g.shadowBlur=14;circle(0,0,156,'#0a1b28','#8ebcd1',2.1);g.shadowBlur=0;
  circle(0,0,150,radial(-26,-35,200,[[0,'#2c4355'],[.58,'#132b3b'],[1,'#0c1b28']]),'#c6e5f0',1.15);
  circle(0,0,141,null,'#567d95',.8);circle(0,0,114,null,'#446a82',.65);
  circle(0,0,163,null,'#80b5d370',.85);
  for(let i=0;i<60;i++){
   const th=i*TAU/60-Math.PI/2,c=Math.cos(th),s=Math.sin(th),r=i%5===0?127:136;
   path([[c*144,s*144],[c*r,s*r]],i%5===0?'#e4f7ff':'#7b9db4',i%5===0?2.1:.8);
  }
  g.font='600 18px Georgia, serif';g.textAlign='center';g.textBaseline='middle';g.fillStyle='#d6ecf8';
  for(let i=1;i<=12;i++){const th=i*TAU/12-Math.PI/2;g.fillText(String(i),Math.cos(th)*106,Math.sin(th)*106)}
  // Exactly one 6-degree increment per second, with a short mechanical settling motion.
  const elapsed=Math.max(0,Math.min(3045,t-2500)),whole=Math.floor(elapsed/1000),frac=elapsed-whole*1000;
  const settle=whole===0?0:sm(0,45,frac),ticks=whole===0?0:whole-1+settle;
  const sec=57+Math.min(3,ticks),minute=8+sec/60,hour=10+minute/60;
  function hand(a,l,w,color){
   const c=Math.cos(a),s=Math.sin(a),nx=-s,ny=c;
   polygon([[-c*11+nx*w*.36,-s*11+ny*w*.36],[c*l,s*l],[-c*11-nx*w*.36,-s*11-ny*w*.36],[-c*15,-s*15]],color);
  }
  hand(hour*TAU/12-Math.PI/2,66,11,'#f1f8fc');
  hand(minute*TAU/60-Math.PI/2,95,8,'#d8ecf9');
  const ss=sec*TAU/60-Math.PI/2;path([[-Math.cos(ss)*14,-Math.sin(ss)*14],[Math.cos(ss)*119,Math.sin(ss)*119]],'#91e0ff',1.65);
  circle(0,0,5.7,'#dff7ff','#91c1d7',.8);circle(0,0,2.3,'#50758f');
  frost(f);
  // Paired points light from six o'clock upwards. The top point lights only at full freeze.
  if(includeStars)for(let i=0;i<12;i++){
   const th=i*TAU/12-Math.PI/2,d=Math.abs(i-6),start=i===0?5545:2610+d*475;
   const z=sm(start,start+105,t),x=Math.cos(th)*188,y=Math.sin(th)*188;
   circle(x,y,1.25,'#6993ae70');
   star(x,y,i===0?22:17,z);
  }
  const freezePulse=sm(7040,7110,t)*(1-sm(7110,7270,t));
  alpha(freezePulse*.3,()=>circle(0,0,180,radial(0,0,180,[[0,'#c4f0ff00'],[.81,'#d4f7ff44'],[1,'#e8faff00']])));
 });
}
// Voronoi-like pieces cut the actual frozen clock, not a separate overlay of random diamonds.
const sites=[[0,0]];
for(let i=0;i<12;i++){const a=i*TAU/12+.13*Math.sin(i*1.7),r=68+rand()*68;sites.push([Math.cos(a)*r,Math.sin(a)*r])}
for(let i=0;i<11;i++){const a=i*TAU/11+.16,r=150+rand()*41;sites.push([Math.cos(a)*r,Math.sin(a)*r])}
function clipCell(p,site,other){
 const dx=other[0]-site[0],dy=other[1]-site[1],mx=(site[0]+other[0])/2,my=(site[1]+other[1])/2,out=[];
 const v=a=>(a[0]-mx)*dx+(a[1]-my)*dy;
 for(let i=0;i<p.length;i++){
  const a=p[i],b=p[(i+1)%p.length],va=v(a),vb=v(b),ia=va<=0,ib=vb<=0;
  if(ia)out.push(a);if(ia!==ib){const f=va/(va-vb);out.push([mix(a[0],b[0],f),mix(a[1],b[1],f)])}
 }return out;
}
const pieces=sites.map((site,i)=>{
 let p=Array.from({length:72},(_,j)=>[Math.cos(j*TAU/72)*211,Math.sin(j*TAU/72)*211]);
 sites.forEach((other,j)=>{if(i!==j&&p.length)p=clipCell(p,site,other)});
 const x=site[0],y=site[1],l=Math.hypot(x,y)||1;return {p,x,y,vx:x/l*(76+rand()*155),vy:y/l*(55+rand()*132),rot:(rand()-.5)*.75,b:rand()};
}).filter(c=>c.p.length>=3);
const off=document.createElement('canvas');off.width=W*S;off.height=H*S;const og=off.getContext('2d');let cached=false;
function fracture(t){
 const u=t-7110;if(u<0||u>1180)return;
 if(!cached){const old=g;g=og;og.setTransform(S,0,0,S,0,0);og.clearRect(0,0,W,H);og.lineCap='round';og.lineJoin='round';clockFace(7110,false);g=old;cached=true}
 const f=1-Math.pow(1-clamp(u/1180),2.2),fade=1-sm(470,1120,u);
 for(const p of pieces)alpha(fade,()=>{
  g.translate(X+p.x+p.vx*f,Y+p.y+p.vy*f+48*f*f);g.rotate(p.rot*f);g.translate(-p.x,-p.y);
  polygon(p.p,null);g.clip();g.drawImage(off,-X,-Y,W,H);
  polygon(p.p,null,'#d9f4ff',.8+1.2*(1-f));
 });
 const hit=sm(0,55,u)*(1-sm(110,390,u));
 alpha(hit*.52,()=>{g.fillStyle=radial(X,Y,470,[[0,'#f0fcff'],[.45,'#a5e5ff66'],[1,'#b5f0ff00']]);g.fillRect(0,0,W,H)});
}
function render(t){
 g=ctx;g.setTransform(S,0,0,S,0,0);g.globalAlpha=1;g.shadowBlur=0;g.lineCap='round';g.lineJoin='round';
 bg(t);if(t<7110)clockFace(t);else{
  fracture(t);
  const u=t-7110,flare=1-sm(100,440,u),expand=1+.85*sm(0,190,u);
  if(flare>0)for(let i=0;i<12;i++){
   const th=i*TAU/12-Math.PI/2,x=X+Math.cos(th)*188,y=Y+Math.sin(th)*188;
   star(x,y,(i===0?22:17)*expand,flare);
  }
 }
 q.style.opacity=String(sm(100,470,t)*(1-sm(1600,1910,t)));
 const a=sm(7610,8190,t);
 if(a>0)alpha(a*.67,()=>{g.fillStyle=radial(X,Y,300,[[0,'#0b1924dd'],[.54,'#0d1c2888'],[1,'#0d1c2800']]);g.fillRect(0,0,W,H)});title.style.opacity=String(a);title.style.transform='translateY(-50%) scale('+mix(1.05,1,a)+')';
 seek.value=String(t);clock.textContent=(t/1000).toFixed(1)+' / 9.6초';
}
let pos=0,playing=false,start=0,raf=0,last=-999;
function stop(){playing=false;cancelAnimationFrame(raf);play.textContent='연출 재생'}
function tick(now){if(!playing)return;pos=Math.min(D,now-start);if(now-last>32||pos===D){render(pos);last=now}if(pos<D&&root.isConnected)raf=requestAnimationFrame(tick);else stop()}
function launch(reset=false){if(reset||pos===D)pos=0;cancelAnimationFrame(raf);playing=true;start=performance.now()-pos;last=-999;play.textContent='일시정지';raf=requestAnimationFrame(tick)}
play.addEventListener('click',()=>playing?stop():launch());again.addEventListener('click',()=>launch(true));seek.addEventListener('input',()=>{stop();pos=Number(seek.value);render(pos)});
render(650);seek.value='0';clock.textContent='0.0 / 9.6초';
return {render, dispose(){stop();}};
})();

  }},
  "chifuyu": {duration:7500, rootId:"chifuyu-godslayer", html:"<div id=\"chifuyu-godslayer\">\n <div class=\"cf-stage\" aria-label=\"나나하라 치후유 역신베기 각성 연출\">\n  <canvas width=\"1600\" height=\"1000\" role=\"img\" aria-label=\"나나하라 문양과 토리이가 참격으로 갈라지고 붉은 테두리의 은빛 달이 떠오르는 연출\"></canvas>\n  <div class=\"cf-quote\" aria-hidden=\"true\"><span>네 운명이 가진</span><span>모든 것을 보여봐라.</span></div>\n  <div class=\"cf-title\" aria-hidden=\"true\">\n   <div class=\"cf-grade\">ULTIMATE RARE</div>\n   <div class=\"cf-name\">나나하라 치후유</div>\n   <div class=\"cf-line\"></div>\n   <div class=\"cf-sub\">역신베기</div>\n   <div class=\"cf-eng\">NANAHARA CHIFUYU</div>\n  </div>\n </div>\n <div class=\"viz-row cf-controls\">\n  <button class=\"btn btn-primary cf-play\" type=\"button\">연출 재생</button>\n  <button class=\"btn cf-restart\" type=\"button\">다시 재생</button>\n  <output class=\"text-small tabular-nums cf-time\">0.0 / 7.5초</output>\n </div>\n <label class=\"sr-only\" for=\"cf-seek\">연출 재생 위치</label>\n <input id=\"cf-seek\" class=\"form-range cf-seek\" type=\"range\" min=\"0\" max=\"7500\" step=\"10\" value=\"0\">\n</div>", css:"\n#chifuyu-godslayer .cf-stage{position:relative;width:100%;aspect-ratio:8/5;container-type:inline-size;overflow:hidden;isolation:isolate;background:#0d0409;color:#fff}\n#chifuyu-godslayer canvas{position:absolute;inset:0;width:100%;height:100%;display:block}\n#chifuyu-godslayer .cf-quote,#chifuyu-godslayer .cf-title{position:absolute;left:4%;right:4%;transform:translateY(-50%);text-align:center;opacity:0;pointer-events:none;font-family:system-ui,\"Malgun Gothic\",\"Noto Sans KR\",sans-serif}\n#chifuyu-godslayer .cf-quote{top:50%;font-size:clamp(17px,4.5cqw,40px);font-weight:800;line-height:1.62;color:#fff0ef;text-shadow:0 0 15px #c14c53,0 3px 10px #120407}\n#chifuyu-godslayer .cf-quote span{display:block}\n#chifuyu-godslayer .cf-title{top:67%;color:#fff5f2;text-shadow:0 2px 7px #160508,0 0 23px #cb4b4b81}\n#chifuyu-godslayer .cf-grade{font-size:clamp(8px,1.6cqw,16px);letter-spacing:.44em;padding-left:.44em;color:#f2a8ad}\n#chifuyu-godslayer .cf-name{font-size:clamp(22px,6.7cqw,66px);font-weight:850;line-height:1.16;letter-spacing:.08em;padding-left:.08em;margin:1.5cqw 0 1.2cqw;color:#fff6f3}\n#chifuyu-godslayer .cf-line{width:63%;height:1px;margin:0 auto 1.4cqw;background:linear-gradient(90deg,transparent,#a13442,#ffe4e2,#a13442,transparent);box-shadow:0 0 8px #d5444b}\n#chifuyu-godslayer .cf-sub{font-size:clamp(14px,4.1cqw,40px);font-weight:750;letter-spacing:.13em;padding-left:.13em;color:#f3cbcc}\n#chifuyu-godslayer .cf-eng{font-size:clamp(8px,1.5cqw,14px);letter-spacing:.32em;padding-left:.32em;margin-top:1.4cqw;color:#dca3a7}\n#chifuyu-godslayer .cf-controls{margin:12px 0 6px}\n#chifuyu-godslayer .cf-time{margin-left:auto;white-space:nowrap}\n", mount(shadow){

return (()=>{
'use strict';
const root=shadow.getElementById('chifuyu-godslayer'),cv=root.querySelector('canvas'),ctx=cv.getContext('2d'),q=root.querySelector('.cf-quote'),title=root.querySelector('.cf-title'),seek=root.querySelector('.cf-seek'),play=root.querySelector('.cf-play'),again=root.querySelector('.cf-restart'),clock=root.querySelector('.cf-time');
let g=ctx;
const W=800,H=500,X=400,Y=250,S=2,D=7500,TAU=2*Math.PI,clamp=v=>Math.max(0,Math.min(1,v)),mix=(a,b,t)=>a+(b-a)*t;
function sm(a,b,t){const u=clamp((t-a)/(b-a));return u*u*(3-2*u)}
function alpha(a,fn){if(a<=0)return;g.save();g.globalAlpha*=clamp(a);fn();g.restore()}
function rng(seed){let n=seed|0;return()=>((n=Math.imul(n,1664525)+1013904223|0)>>>0)/4294967296}
const rand=rng(52781);
function radial(x,y,r,stops){const q=g.createRadialGradient(x,y,0,x,y,r);for(const [p,c]of stops)q.addColorStop(p,c);return q}
function linear(x1,y1,x2,y2,stops){const q=g.createLinearGradient(x1,y1,x2,y2);for(const [p,c]of stops)q.addColorStop(p,c);return q}
function path(p,c,w=1){if(p.length<2)return;g.beginPath();g.moveTo(...p[0]);for(let i=1;i<p.length;i++)g.lineTo(...p[i]);g.lineWidth=w;g.strokeStyle=c;g.stroke()}
function polygon(p,c,stroke,w=1){g.beginPath();g.moveTo(...p[0]);for(let i=1;i<p.length;i++)g.lineTo(...p[i]);g.closePath();if(c){g.fillStyle=c;g.fill()}if(stroke){g.strokeStyle=stroke;g.lineWidth=w;g.stroke()}}
function shape(fill,stroke,w,draw){g.beginPath();draw(g);g.closePath();if(fill){g.fillStyle=fill;g.fill()}if(stroke){g.strokeStyle=stroke;g.lineWidth=w;g.stroke()}}
function circle(x,y,r,fill,stroke,w=1){g.beginPath();g.arc(x,y,r,0,TAU);if(fill){g.fillStyle=fill;g.fill()}if(stroke){g.strokeStyle=stroke;g.lineWidth=w;g.stroke()}}
function bg(t,final=false){
 g.fillStyle=radial(X,Y,535,final?[[0,'#30121b'],[.52,'#160b11'],[1,'#050307']]:[[0,'#3b1118'],[.48,'#20090f'],[1,'#070407']]);g.fillRect(0,0,W,H);
}
// Stylized five-petal blossom crest, using traditional floral geometric motifs.
function crest(t){
 const a=sm(1370,2100,t);if(a<=0)return;
 alpha(a,()=>{
  g.translate(X,240);const scale=mix(.78,1,a);g.scale(scale,scale);
  circle(0,0,139,radial(0,0,139,[[0,'#aa243b1f'],[.65,'#be2c3f23'],[1,'#a92b3900']]));
  // Continuous five-lobed sakura silhouette, with small petal-tip notches.
  function blossom(){
   const rot=(x,y,i)=>{const an=i*TAU/5,c=Math.cos(an),sn=Math.sin(an);return [x*c-y*sn,x*sn+y*c]};
   g.beginPath();g.moveTo(...rot(-34,-47,0));
   for(let i=0;i<5;i++){
    const p=(x,y)=>rot(x,y,i);
    g.bezierCurveTo(...p(-42,-61),...p(-31,-81),...p(-13,-91));
    g.quadraticCurveTo(...p(-6,-98),...p(0,-86));
    g.quadraticCurveTo(...p(6,-98),...p(13,-91));
    g.bezierCurveTo(...p(31,-81),...p(42,-61),...p(34,-47));
   }
   g.closePath();
  }
  g.shadowColor='#bd384a';g.shadowBlur=13;blossom();g.fillStyle='#2a0c13';g.fill();
  g.strokeStyle='#cf5960';g.lineWidth=3;g.stroke();g.shadowBlur=0;
  g.save();g.scale(.91,.91);blossom();g.strokeStyle='#e08a867f';g.lineWidth=2.2;g.stroke();g.restore();
  circle(0,0,5.7,'#d87877');
  for(let i=0;i<8;i++){const z=i*TAU/8,c=Math.cos(z),sn=Math.sin(z),r=22+(i%2)*4;path([[c*5,sn*5],[c*r,sn*r]],'#e19891',1.7);circle(c*r,sn*r,3.1,'#e19891')}

 });
}
function torii(t){
 const a=sm(2070,3350,t);if(a<=0)return;
 alpha(sm(2070,2270,t),()=>{
  // The gate remains fixed; a bottom-up reveal builds its actual geometry.
  const edge=mix(451,57,a);g.beginPath();g.rect(0,edge,W,H-edge);g.clip();
  const wood=linear(0,40,0,448,[[0,'#611922'],[.42,'#42131a'],[1,'#1a090d']]),rim='#af3b44';
  // Broad, upturned kasagi roof with subtle crimson edge; columns rise as one silhouette.
  shape('#260b12',rim,1.7,c=>{
   c.moveTo(85,75);c.quadraticCurveTo(174,98,400,96);c.quadraticCurveTo(626,98,715,75);
   c.lineTo(699,116);c.quadraticCurveTo(620,130,400,125);c.quadraticCurveTo(180,130,101,116);c.closePath()
  });
  shape('#10080c','#b54146',1.25,c=>{c.moveTo(62,64);c.quadraticCurveTo(166,88,400,84);c.quadraticCurveTo(634,88,738,64);c.lineTo(715,83);c.quadraticCurveTo(630,107,400,103);c.quadraticCurveTo(170,107,85,83);c.closePath()});
  path([[84,81],[173,101],[400,97],[627,101],[716,81]],'#e4655569',1.5);
  polygon([[154,155],[646,155],[646,176],[154,176]],wood,rim,1.3);
  polygon([[189,116],[229,119],[218,440],[179,440]],wood,rim,1.5);
  polygon([[571,119],[611,116],[621,440],[582,440]],wood,rim,1.5);
  polygon([[179,414],[219,414],[219,448],[174,448]],'#1a0a11','#942f39',1.2);
  polygon([[581,414],[621,414],[626,448],[581,448]],'#1a0a11','#942f39',1.2);
  polygon([[382,124],[418,124],[418,164],[382,164]],'#47151e','#a43b43',1.35);
  for(const x of [199,601])path([[x,181],[x+((x<400)?-7:7),430]],'#76253078',1.25);
  // Ground shadow anchors the large gate.
  g.save();g.globalAlpha*=a;g.fillStyle=linear(0,438,0,470,[[0,'#0a0508bc'],[1,'#0a050800']]);g.fillRect(126,438,548,40);g.restore();
  if(a<.999){
   const light=sm(0,.05,a)*(1-sm(.94,1,a));
   alpha(light,()=>{
    const span=edge>=177?[[180,230],[570,622]]:edge>=141?[[154,646]]:[[95,705]];
    g.shadowColor='#ff4044';g.shadowBlur=13;
    for(const [l,r] of span)path([[l,edge+1],[r,edge+1]],'#e76260',2.5);
    g.shadowBlur=0;
   });
  }
 });
}
const cuts=[
 {a:[816,-36],b:[-24,474],at:3400},
 {a:[-24,32],b:[822,395],at:3470},
 {a:[601,-32],b:[215,534],at:3545},
 {a:[13,482],b:[814,44],at:3610},
 {a:[824,254],b:[-25,247],at:3685}
];
const cutSparks=Array.from({length:48},()=>({f:rand(),cut:Math.floor(rand()*5),n:(rand()<.5?-1:1)*(80+rand()*220),v:20+rand()*120,a:rand()*TAU,life:.24+rand()*.6,w:1+rand()*2.3}));
function slash(t){
 for(const [i,c] of cuts.entries()){
  const u=t-c.at;if(u<=0||u>650)continue;
  const p=sm(0,150,u),a=sm(0,27,u)*(1-sm(175,650,u)),dx=c.b[0]-c.a[0],dy=c.b[1]-c.a[1],l=Math.hypot(dx,dy)||1,nx=-dy/l,ny=dx/l;
  const pt=(f,n=0)=>[c.a[0]+dx*f+nx*n,c.a[1]+dy*f+ny*n],w=i===4?31:i===0?27:21;
  alpha(a,()=>{
   // The wide black blade scar, deep crimson cutting edge and narrow hot leading edge.
   g.shadowColor='#c61d2d';g.shadowBlur=25;
   polygon([pt(0),pt(p*.2,w*.40),pt(p*.63,w*1.32),pt(p),pt(p*.76,-w*.42),pt(p*.35,-w*.54)],'#8618239d');
   g.shadowBlur=0;
   polygon([pt(0),pt(p*.22,w*.24),pt(p*.62,w),pt(p),pt(p*.78,-w*.28),pt(p*.38,-w*.38)],'#cf2634');
   polygon([pt(0),pt(p*.23,w*.12),pt(p*.62,w*.60),pt(p),pt(p*.78,-w*.15),pt(p*.38,-w*.21)],'#120409');
   path([pt(0),pt(p*.22,w*.24),pt(p*.62,w),pt(p)],'#ffc3bc',2.5);
   path([pt(p*.08,-w*.20),pt(p*.48,-w*.51),pt(p*.89,-w*.13)],'#e93140',1.55);
   if(p<.998){
    const v=pt(p);g.fillStyle=radial(v[0],v[1],54,[[0,'#ffe1d7a0'],[.26,'#fa50516a'],[1,'#e2313500']]);g.fillRect(v[0]-54,v[1]-54,108,108);
   }
  });
 }
 for(const e of cutSparks){
  const c=cuts[e.cut],age=(t-c.at-150*e.f)/1000;if(age<=0||age>=e.life)continue;
  const dx=c.b[0]-c.a[0],dy=c.b[1]-c.a[1],len=Math.hypot(dx,dy)||1,nx=-dy/len,ny=dx/len,tx=dx/len,ty=dy/len;
  const x=mix(c.a[0],c.b[0],e.f)+(nx*e.n+tx*e.v)*age,y=mix(c.a[1],c.b[1],e.f)+(ny*e.n+ty*e.v)*age+14*age*age;
  alpha((1-age/e.life)*sm(0,.025,age),()=>path([[x-(nx*e.n+tx*e.v)*.035,y-(ny*e.n+ty*e.v)*.035],[x,y]],e.w>2.5?'#ffc4ad':'#cb4850',e.w*.66));
 }
}
function side(p,c){return (c.b[0]-c.a[0])*(p[1]-c.a[1])-(c.b[1]-c.a[1])*(p[0]-c.a[0])}
function split(p,c,s){let out=[];for(let i=0;i<p.length;i++){const a=p[i],b=p[(i+1)%p.length],va=side(a,c)*s,vb=side(b,c)*s,ia=va>=-1e-6,ib=vb>=-1e-6;if(ia)out.push(a);if(ia!==ib){const f=va/(va-vb);out.push([mix(a[0],b[0],f),mix(a[1],b[1],f)])}}return out}
function area(p){let a=0;for(let i=0;i<p.length;i++){let j=(i+1)%p.length;a+=p[i][0]*p[j][1]-p[j][0]*p[i][1]}return Math.abs(a*.5)}
let polygons=[[[0,0],[W,0],[W,H],[0,H]]];for(const c of cuts)polygons=polygons.flatMap(p=>[split(p,c,1),split(p,c,-1)].filter(p=>p.length>=3&&area(p)>.05));
const pieces=polygons.map(p=>{const x=p.reduce((s,v)=>s+v[0],0)/p.length,y=p.reduce((s,v)=>s+v[1],0)/p.length,dx=x-X,dy=y-Y,l=Math.hypot(dx,dy)||1;return {p,x,y,vx:dx/l*(85+rand()*100),vy:dy/l*(50+rand()*135),rot:(rand()-.5)*.38}});
const off=document.createElement('canvas');off.width=W*S;off.height=H*S;const og=off.getContext('2d');let cached=false;
function fracture(t){
 const u=t-3840;if(u<0||u>1010)return;
 if(!cached){const prev=g;g=og;g.setTransform(S,0,0,S,0,0);g.lineCap='round';g.lineJoin='round';og.clearRect(0,0,W,H);crest(3838);torii(3838);g=prev;cached=true}
 const f=1-Math.pow(1-clamp(u/1010),2.2),a=1-sm(320,960,u);
 for(const s of pieces)alpha(a,()=>{
  g.translate(s.x+s.vx*f,s.y+s.vy*f+25*f*f);g.rotate(s.rot*f);g.translate(-s.x,-s.y);
  polygon(s.p,null);g.clip();g.drawImage(off,0,0,W,H);polygon(s.p,null,'#dc4a5557',1);
 });
 const hit=sm(0,50,u)*(1-sm(100,380,u));alpha(hit*.46,()=>{g.fillStyle=radial(X,Y,500,[[0,'#f8c0bf'],[.5,'#db40405e'],[1,'#e7324200']]);g.fillRect(0,0,W,H)});
}
const craters=Array.from({length:19},()=>({x:(rand()-.5)*154,y:(rand()-.5)*150,r:7+rand()*23,a:.035+rand()*.095,angle:rand()*TAU}));
const grains=Array.from({length:110},()=>({a:rand()*TAU,r:Math.sqrt(rand())*100,s:rand()*1.8+.5,c:rand()}));
function moon(t){
 const rise=sm(4330,5060,t),a=sm(4330,4490,t);if(a<=0)return;
 const y=mix(342,141,rise),r=100;
 alpha(a,()=>{
  // Silver lunar surface, surrounded by a narrow red burning rim.
  circle(X,y,172,radial(X,y,172,[[0,'#fa6a511c'],[.54,'#e32f3e25'],[.67,'#d7384a24'],[1,'#e02c3900']]));
  g.shadowColor='#e13b49';g.shadowBlur=23;circle(X,y,r,radial(X-30,y-33,145,[[0,'#fffefc'],[.44,'#e7e9ec'],[.80,'#c4c7d0'],[1,'#9699a6']]),'#e94d52',2.2);g.shadowBlur=0;
  g.save();g.beginPath();g.arc(X,y,r-1,0,TAU);g.clip();
  for(const v of craters)alpha(v.a,()=>{g.beginPath();g.ellipse(X+v.x,y+v.y,v.r,v.r*.57,v.angle,0,TAU);g.fillStyle='#777b8a';g.fill()});
  for(const v of grains)alpha(.055+v.c*.07,()=>circle(X+Math.cos(v.a)*v.r,y+Math.sin(v.a)*v.r,v.s,'#626777'));
  g.restore();circle(X,y,r+1,null,'#fe7e7c',1.2);
 });
}
const dust=Array.from({length:37},()=>({x:rand()*W,y:rand()*H,s:.5+rand()*1.6,phi:rand()*TAU}));
function residue(t){
 const a=sm(4330,5120,t);
 for(const m of dust)alpha(a*.32,()=>{g.fillStyle='#d45c64';g.fillRect(m.x+Math.sin(t*.0011+m.phi)*8,m.y-(t-4330)*.007,m.s,m.s)});
}
function render(t){
 g=ctx;g.setTransform(S,0,0,S,0,0);g.globalAlpha=1;g.shadowBlur=0;g.lineCap='round';g.lineJoin='round';
 bg(t,t>=3840);
 const shock=t-3685,k=shock>=0&&shock<290?Math.exp(-shock/74):0;
 g.save();g.translate(Math.sin(shock*.124)*7*k,Math.cos(shock*.10)*5*k);
 if(t<3840){crest(t);torii(t)}else{moon(t);residue(t);fracture(t)}
 slash(t);g.restore();
 q.style.opacity=String(sm(80,430,t)*(1-sm(1620,2020,t)));
 const a=sm(5060,5640,t);title.style.opacity=String(a);title.style.transform='translateY(-50%) scale('+mix(1.065,1,a)+')';
 seek.value=String(t);clock.textContent=(t/1000).toFixed(1)+' / 7.5초';
}
let pos=0,playing=false,start=0,raf=0,last=-999;
function stop(){playing=false;cancelAnimationFrame(raf);play.textContent='연출 재생'}
function tick(now){if(!playing)return;pos=Math.min(D,now-start);if(now-last>32||pos===D){render(pos);last=now}if(pos<D&&root.isConnected)raf=requestAnimationFrame(tick);else stop()}
function launch(reset=false){if(reset||pos===D)pos=0;cancelAnimationFrame(raf);playing=true;start=performance.now()-pos;last=-999;play.textContent='일시정지';raf=requestAnimationFrame(tick)}
play.addEventListener('click',()=>playing?stop():launch());again.addEventListener('click',()=>launch(true));seek.addEventListener('input',()=>{stop();pos=Number(seek.value);render(pos)});
render(650);seek.value='0';clock.textContent='0.0 / 7.5초';
return {render, dispose(){stop();}};
})();

  }},
  "lee-jisoo": {duration:7600, rootId:"jisoo-five-stamps", html:"<div id=\"jisoo-five-stamps\">\n  <div class=\"ji-stage\" aria-label=\"이지수 각성 연출 미리보기\">\n    <canvas width=\"1600\" height=\"1000\" role=\"img\" aria-label=\"검붉은 먹물이 휘몰아치고 백 야 천 주 살 다섯 글자가 차례로 나타나며 검붉은 균열을 남기는 연출\"></canvas>\n    <div class=\"ji-quote\"><div>이 저주는...</div><div>내 대에서 끊겠어.</div></div>\n    <div class=\"ji-title\"><div class=\"ji-rarity\">ULTIMATE RARE</div><div class=\"ji-ko\">이지수</div><div class=\"ji-rule\"></div><div class=\"ji-en\">LEE JISOO</div></div>\n  </div>\n  <div class=\"viz-row ji-controls\">\n    <button type=\"button\" class=\"btn btn-primary ji-play\">연출 재생</button><button type=\"button\" class=\"btn ji-restart\">다시 재생</button>\n    <output class=\"text-small tabular-nums ji-time\">0.0 / 7.6초</output>\n  </div>\n  <input class=\"form-range ji-seek\" type=\"range\" min=\"0\" max=\"7600\" step=\"10\" value=\"0\" aria-label=\"이지수 연출 재생 위치\">\n</div>", css:"\n#jisoo-five-stamps .ji-stage{position:relative;width:100%;aspect-ratio:8/5;overflow:hidden;isolation:isolate;container-type:inline-size;background:#080406;color:#fff}\n#jisoo-five-stamps canvas{display:block;position:absolute;inset:0;width:100%;height:100%}\n#jisoo-five-stamps .ji-quote,#jisoo-five-stamps .ji-title{position:absolute;left:4%;right:4%;top:50%;text-align:center;transform:translateY(-50%);pointer-events:none}\n#jisoo-five-stamps .ji-quote{font-size:clamp(15px,4.8cqw,47px);line-height:1.55;font-weight:760;color:#fff5f4;text-shadow:0 2px 7px #070000,0 0 16px #d83c37;letter-spacing:.04em}\n#jisoo-five-stamps .ji-quote>div+div{margin-top:1.4cqw}\n#jisoo-five-stamps .ji-title{opacity:0;color:#fff;font-weight:800;text-shadow:0 2px 8px #090305,0 0 23px #df4137}\n#jisoo-five-stamps .ji-rarity{font-size:clamp(9px,1.55cqw,16px);letter-spacing:.45em;padding-left:.45em;color:#e9c6c3;font-weight:500}\n#jisoo-five-stamps .ji-ko{font-size:clamp(22px,8.2cqw,78px);letter-spacing:.19em;padding-left:.19em;line-height:1.18;margin:1.4cqw 0 1.6cqw}\n#jisoo-five-stamps .ji-rule{height:1px;width:60%;margin:0 auto;background:linear-gradient(90deg,transparent,#df524a,#fff3eb,#df524a,transparent);box-shadow:0 0 7px #e43c35}\n#jisoo-five-stamps .ji-en{font-size:clamp(10px,1.75cqw,16px);letter-spacing:.4em;padding-left:.4em;margin-top:2cqw;color:#e3bcb9;font-weight:500}\n#jisoo-five-stamps .ji-controls{margin:12px 0 6px}\n#jisoo-five-stamps .ji-time{margin-left:auto;white-space:nowrap}\n", mount(shadow){

return (()=>{
'use strict';
const root=shadow.getElementById('jisoo-five-stamps'),cv=root.querySelector('canvas'),ctx=cv.getContext('2d'),quote=root.querySelector('.ji-quote'),q2=quote.children[1],title=root.querySelector('.ji-title'),btn=root.querySelector('.ji-play'),again=root.querySelector('.ji-restart'),seek=root.querySelector('.ji-seek'),time=root.querySelector('.ji-time');
const W=800,H=500,D=7600,TA=5260,TAU=Math.PI*2;
const clamp=x=>Math.max(0,Math.min(1,x)),smooth=(a,b,x)=>{let f=clamp((x-a)/(b-a));return f*f*(3-2*f)},fade=(a,b,c,d,t)=>smooth(a,b,t)*(1-smooth(c,d,t)),lerp=(a,b,t)=>a+(b-a)*t;
let seed=18431;const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296),rand=(a,b)=>lerp(a,b,random());
const red='#b90c13';
const rays=Array.from({length:31},(_,i)=>({a:i*TAU/31+rand(-.11,.11),len:rand(150,510),w:rand(7,58),o:rand(.26,.88),bend:rand(-.4,.4),r:rand(65,165)}));
const flakes=Array.from({length:115},()=>({a:rand(0,TAU),r:rand(14,250),v:rand(95,410),len:rand(2,20),w:rand(.6,3.8),k:rand(0,TAU)}));
const scratches=Array.from({length:46},()=>({x:rand(-180,730),y:rand(-105,105),len:rand(20,175),thick:rand(.8,7),slope:rand(-.08,.08),d:rand(0,1)}));
function polygon(c,p,color){c.fillStyle=color;c.beginPath();p.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.closePath();c.fill()}
function stroke(c,x1,y1,x2,y2,color,w){c.strokeStyle=color;c.lineWidth=w;c.beginPath();c.moveTo(x1,y1);c.lineTo(x2,y2);c.stroke()}
function bloom(x,y,r,stops){let grad=ctx.createRadialGradient(x,y,0,x,y,r);stops.forEach(([p,c])=>grad.addColorStop(p,c));ctx.fillStyle=grad;ctx.fillRect(x-r,y-r,r*2,r*2)}
// Original pressure-shaped calligraphy. Each stroke is independently tapered and lightly frayed.
function brush(c,points,widths,color){
 // Catmull-Rom centerline samples retain the sharp tapered ends, but round the pressure curves.
 let samples=[],ws=[];
 const cat=(a,b,d,e,t)=>.5*((2*b)+(-a+d)*t+(2*a-5*b+4*d-e)*t*t+(-a+3*b-3*d+e)*t*t*t);
 for(let i=0;i<points.length-1;i++){
  const a=points[Math.max(0,i-1)],b=points[i],d=points[i+1],e=points[Math.min(points.length-1,i+2)];
  for(let j=0;j<7;j++){let t=j/7;samples.push([cat(a[0],b[0],d[0],e[0],t),cat(a[1],b[1],d[1],e[1],t)]);ws.push(lerp(widths[i],widths[i+1],t))}
 }
 samples.push(points[points.length-1]);ws.push(widths[widths.length-1]);
 let left=[],right=[];
 for(let i=0;i<samples.length;i++){
  let p=samples[i],a=samples[Math.max(0,i-1)],b=samples[Math.min(samples.length-1,i+1)],dx=b[0]-a[0],dy=b[1]-a[1],m=Math.hypot(dx,dy)||1,nx=-dy/m,ny=dx/m;
  let w=ws[i]*.5,rough=Math.min(1.2,w*.13)*Math.sin(i*2.17+p[0]*.22);
  left.push([p[0]+nx*(w+rough),p[1]+ny*(w+rough)]);right.push([p[0]-nx*(w-rough),p[1]-ny*(w-rough)]);
 }
 polygon(c,left.concat(right.reverse()),color);
}
// Individual generic typographic glyph outlines, ink-stamped with a custom procedural treatment.
const glyphPaths = ["M23.125 41.625V120.375H25.5C31.875 120.375 38.0 116.875 38.0 115.125V109.375H87.5V119.75H89.875C95.25 119.75 102.5 116.5 102.625 115.5V47.625C105.25 47.125 106.875 46.125 107.625 45.125L93.25 33.75L86.25 41.625H54.375C59.75 35.75 65.375 27.375 69.875 19.375H115.0C116.875 19.375 118.25 18.75 118.625 17.375C112.625 12.375 102.75 5.125 102.75 5.125L94.125 15.875H6.625L7.625 19.375H51.625C51.125 26.625 50.375 35.5 49.625 41.625H39.0L23.125 35.25ZM87.5 45.25V72.375H38.0V45.25ZM87.5 105.875H38.0V76.0H87.5Z", "M54.375 4.0V22.75H4.75L5.75 26.25H33.625C26.625 46.25 14.625 65.5 3.5 77.0L4.75 78.125C11.125 74.75 17.25 70.75 23.0 65.875V121.125H25.75C31.375 121.125 37.375 118.375 37.625 117.25V60.125C39.875 59.625 41.125 58.875 41.5 57.75L34.125 55.0C39.25 49.25 44.0 42.75 48.125 35.5C51.0 35.875 52.75 35.0 53.375 33.375L36.875 26.25H66.75C61.75 48.125 51.125 68.25 39.875 80.875L41.25 82.0C48.0 78.125 54.25 73.375 59.875 67.625C63.125 77.5 67.0 86.25 72.375 93.875C63.625 104.25 52.375 113.0 38.25 119.5L39.125 121.0C55.5 116.375 68.5 109.75 78.625 101.5C86.625 110.0 97.125 116.625 111.25 121.125C112.375 113.25 115.75 108.5 122.75 106.25L122.875 104.875C108.875 102.375 97.125 98.5 87.625 93.125C98.75 81.125 105.625 66.625 110.25 50.625C113.25 50.375 114.5 49.875 115.5 48.5L101.625 36.125L93.5 44.375H76.625C78.25 41.125 79.875 37.75 81.375 34.125C84.125 34.25 85.75 33.25 86.25 31.75L69.25 26.25H116.875C118.75 26.25 120.0 25.625 120.375 24.25C114.875 19.0 105.375 11.25 105.375 11.25L96.875 22.75H69.75V9.125C73.125 8.5 74.125 7.25 74.375 5.5ZM69.375 56.25C71.75 60.5 73.75 66.125 73.875 71.125C84.375 80.625 97.625 61.0 71.25 53.5L74.75 47.875H94.25C91.125 62.0 85.875 75.0 78.0 86.5C71.0 80.75 65.625 73.875 61.75 65.625C64.5 62.75 67.0 59.625 69.375 56.25Z", "M100.25 43.625 91.625 54.5H66.75C67.875 44.375 68.125 33.25 68.375 21.25H116.25C117.875 21.25 119.25 20.625 119.625 19.375C113.75 13.75 103.75 6.625 103.75 6.625L95.0 17.625H5.875L6.75 21.25H51.75C51.75 33.25 51.75 44.25 50.75 54.5H10.75L11.625 58.125H50.375C47.375 82.875 37.375 102.625 3.75 119.125L4.875 121.0C48.625 107.0 61.75 86.875 66.125 59.375C69.75 80.75 79.375 106.75 108.5 121.25C109.625 113.0 114.0 109.125 121.375 107.625L121.5 106.25C87.75 95.125 72.875 77.0 68.0 58.125H112.5C114.25 58.125 115.625 57.5 116.0 56.25C110.125 50.75 100.25 43.625 100.25 43.625Z", "M53.0 16.125V67.875H55.25C58.375 67.875 61.75 67.0 64.125 66.0C62.75 87.5 57.25 105.125 24.25 119.25L25.25 121.0C73.875 109.625 77.875 87.75 79.5 58.0H84.75V106.75C84.75 116.0 86.375 119.0 97.0 119.0H104.375C118.875 119.0 123.5 116.0 123.5 110.5C123.5 107.75 122.75 106.125 119.5 104.375L119.125 85.375H117.625C115.625 93.25 113.5 101.125 112.375 103.5C111.625 104.75 111.25 105.0 110.25 105.125C109.25 105.25 107.875 105.25 106.125 105.25H101.625C99.375 105.25 99.125 104.625 99.125 102.875V58.0H99.5V65.875H102.0C107.0 65.875 114.625 63.25 114.875 62.375V22.5C117.5 21.875 119.375 20.75 120.25 19.625L105.25 8.125L98.125 16.125H68.625L53.0 9.875ZM99.5 19.625V54.5H67.875V19.625ZM32.0 23.125V76.0H21.375V23.125ZM7.625 19.625V99.0H9.875C16.0 99.0 21.375 95.75 21.375 94.125V79.625H32.0V91.125H34.25C39.125 91.125 45.75 88.25 46.0 87.375V25.5C48.5 25.0 50.25 23.875 51.125 22.875L37.375 12.25L30.75 19.625H21.875L7.625 13.625Z", "M25.0 45.375V65.5H3.625L4.625 69.125H21.875C18.375 83.625 12.0 98.0 2.375 108.375L3.625 110.0C12.0 104.75 19.25 98.75 25.0 91.625V120.875H27.625C32.625 120.875 38.5 118.125 38.5 116.875V76.5C42.375 81.75 46.25 88.75 47.25 95.125C59.0 104.0 70.125 81.125 38.5 73.875V69.125H56.5C58.25 69.125 59.5 68.5 59.75 67.125C58.0 65.25 55.5 62.875 53.25 60.875C54.75 59.75 55.625 57.875 55.125 55.875C53.875 51.625 48.875 49.625 42.0 48.75L41.75 48.875C42.375 48.375 42.625 47.75 42.75 47.0ZM46.0 61.0 42.875 65.5H38.5V50.25C40.0 50.0 41.0 49.625 41.5 49.125L41.125 49.5C42.875 51.75 44.0 55.625 44.25 58.125C44.625 59.5 45.25 60.375 46.0 61.0ZM39.25 3.625C37.5 8.5 35.0 13.75 32.0 19.125C25.75 17.0 18.0 15.25 8.625 14.375L7.625 15.625C13.5 18.625 20.25 22.875 26.625 27.5C20.375 36.375 12.625 44.875 3.875 51.25L4.75 52.625C16.25 48.0 26.25 41.375 34.5 34.0C38.75 37.75 42.5 41.5 45.125 45.125C55.875 48.375 59.875 35.0 43.625 24.625C46.875 20.875 49.625 17.125 52.0 13.5C55.0 13.875 56.125 13.0 56.75 11.75ZM95.125 64.75C92.75 73.125 89.25 81.0 84.375 88.125C78.0 82.0 72.875 74.375 69.75 64.75ZM58.5 61.25 59.625 64.75H67.375C69.875 77.375 73.625 87.375 78.75 95.5C70.25 105.5 58.875 113.625 44.375 119.5L45.25 121.25C61.625 117.25 74.625 111.25 84.75 103.25C91.5 110.875 100.0 116.625 110.375 121.25C112.375 114.25 116.875 109.75 122.75 108.625L123.0 107.125C112.25 104.5 102.125 100.75 93.5 95.25C101.125 87.125 106.625 77.625 110.5 67.125C113.5 66.75 114.75 66.5 115.5 65.125L102.5 53.5L94.625 61.25ZM63.625 13.375V24.0C63.625 34.25 63.25 46.75 56.0 56.75L57.0 58.0C74.875 49.125 76.75 33.75 76.75 24.0V16.875H89.0V40.75C89.0 48.75 90.0 51.375 99.25 51.375H105.25C116.625 51.375 121.25 48.875 121.25 43.875C121.25 41.5 120.625 40.0 117.625 38.5L117.125 29.0H115.75C114.25 33.375 112.75 37.125 111.875 38.375C111.25 39.125 110.5 39.25 109.75 39.25C109.125 39.25 108.0 39.25 106.875 39.25H103.875C102.375 39.25 102.125 38.875 102.125 37.625V18.0C104.25 17.625 105.625 17.0 106.25 16.125L94.25 6.25L87.75 13.375H79.0L63.625 7.75Z"];
const stamps=['百','夜','天','呪','殺'].map((character,i)=>({
 character,path:new Path2D(glyphPaths[i]),x:94+i*153,y:246+[-4,13,-14,12,-5][i],
 time:2800+i*275,angle:[-.08,.045,-.03,.06,-.055][i],size:[1.07,.93,1.1,.96,1.05][i],
 orientation:i%2?1:-1
}));
function stampGlyph(stamp,i){
 const c=document.createElement('canvas');c.width=330;c.height=330;const g=c.getContext('2d');
 g.setTransform(2,0,0,2,40,34);g.lineJoin='round';g.lineCap='round';
 g.shadowColor=i===4?'#ffdfd2':'#ef211d';g.shadowBlur=20;g.strokeStyle=i===4?'#fff0e7':'#ef3029';g.lineWidth=5.8;g.stroke(stamp.path);
 g.shadowBlur=0;g.fillStyle='#100305';g.fill(stamp.path);
 g.strokeStyle=i===4?'#f4d4ca':'#c6201e';g.lineWidth=1.2;g.stroke(stamp.path);
 return c;
}
const stampImages=stamps.map(stampGlyph);
const stampBursts=stamps.map((s,i)=>Array.from({length:19},()=>({angle:rand(0,TAU),len:rand(22,130),width:rand(1.2,12),bend:rand(-18,18),speed:rand(30,100)})));
function background(t){
 ctx.globalAlpha=1;let v=ctx.createRadialGradient(400,245,12,400,250,500);v.addColorStop(0,'#2f0c12');v.addColorStop(.46,'#16070b');v.addColorStop(1,'#060304');ctx.fillStyle=v;ctx.fillRect(0,0,W,H);
 let surge=fade(2710,3300,4540,5180,t);
 if(surge){ctx.globalAlpha=surge*.95;bloom(400,252,530,[[0,'#f51119'],[.34,'#ba050c'],[.73,'#690911'],[1,'#20030600']]);ctx.globalAlpha=1}
 for(const f of flakes.slice(0,63)){let a=.3+.18*Math.sin(f.k+t/900),r=f.r+((t/1000*f.v*.12)%90),x=400+Math.cos(f.a)*r,y=250+Math.sin(f.a)*r;ctx.globalAlpha=a*(1-.5*surge);ctx.fillStyle='#cb2726';ctx.fillRect(x,y,f.w,f.w*.75)}
 ctx.globalAlpha=1;
}
function inkPressure(t){
 let build=smooth(300,2700,t),hit=fade(2700,3000,4630,5150,t);
 const opacity=(.21+build*.29)*(1-smooth(4600,5150,t));
 ctx.save();ctx.translate(400,250);ctx.rotate(-.19+build*.14);ctx.globalAlpha=opacity;
 for(let i=0;i<rays.length;i++){
  let d=rays[i],a=d.a,rr=d.r*(1.15-.35*build),le=d.len*(.68+.45*build+hit*.24),w=d.w*(.4+build*.35+.5*hit);
  ctx.save();ctx.rotate(a);ctx.globalAlpha=opacity*d.o;
  let bend=d.bend*w*1.8;
  const ink=ctx.createLinearGradient(rr,0,rr+le,bend);ink.addColorStop(0,i%3===0?'#e31720':'#8d1017');ink.addColorStop(.5,i%3===0?'#70060c':'#54060c');ink.addColorStop(1,'#1f030400');
  brush(ctx,[[rr,-w*.3],[rr+le*.15,-w*.12],[rr+le*.44,bend*.6],[rr+le*.77,bend+w*.14],[rr+le,bend]], [w*1.35,w*.98,w*.48,w*.23,1],ink);
  for(let j=0;j<3;j++){let y=-w*.36+j*w*.24;brush(ctx,[[rr+le*.14,y],[rr+le*.38,y+bend*.4],[rr+le*.75,y+bend],[rr+le*.91,y+bend*.9]],[1.8,3.6,1.4,0.4],j%2===0?'#300206':'#db151d');}
  ctx.restore();
 }
 ctx.restore();
 // Red, dry-brush arcs around the outer edges. The center remains readable.
 const a=fade(420,1350,2780,3100,t);
 if(a>0){
  ctx.save();ctx.translate(400,250);ctx.rotate(-.28);ctx.globalAlpha=a*.53;
  for(let i=0;i<4;i++){
   ctx.beginPath();ctx.ellipse(0,0,326+i*10,198+i*5,0,.15+i*.05,1.45-i*.08);ctx.strokeStyle=i%2?'#b52127':'#6f1118';ctx.lineWidth=3+i*1.7;ctx.stroke();
   ctx.beginPath();ctx.ellipse(0,0,326+i*10,198+i*5,0,3.42+i*.06,4.96-i*.04);ctx.stroke();
  }ctx.restore();
 }
}
function inkBand(t){
 let a=fade(2750,3050,4670,5150,t);if(!a)return;
 ctx.save();ctx.translate(400,250);ctx.rotate(-.055);ctx.globalAlpha=a;
 // Multiple irregular brush strands create a wide black ink field with dry edges.
 polygon(ctx,[[-510,-137],[-390,-157],[-235,-139],[-61,-152],[92,-129],[247,-144],[510,-123],[535,108],[380,117],[207,147],[61,125],[-115,153],[-290,132],[-520,156]],'#050304');
 for(const s of scratches){
  const y=s.y*1.38+Math.sign(s.y)*35,x=s.x-400;
  polygon(ctx,[[x,y],[x+s.len*.33,y-s.thick],[x+s.len,y+s.slope*s.len],[x+s.len*.71,y+s.thick*.7],[x+s.len*.19,y+s.thick*.2]],s.d>.3?'#080305':'#9a111a');
 }
 for(const s of scratches){
  const edge=s.y<0?-145:145, y=edge+s.y*.16, x=s.x-400;
  brush(ctx,[[x,y],[x+s.len*.22,y+s.thick*.7],[x+s.len*.65,y-s.thick*.4],[x+s.len,y+s.slope*10]],[1,s.thick+2,s.thick*.65,0.4],s.d>.18?'#050304':'#ae141c');
 }
 ctx.restore();
}
function fractures(t){
 const finish=1-smooth(4770,5200,t);
 for(let i=0;i<stamps.length;i++){
  const st=stamps[i],u=t-st.time,hit=smooth(0,125,u),active=hit*finish;
  if(active<=0)continue;
  const x=st.x,y=st.y,side=st.orientation;
  ctx.save();ctx.translate(x,y);ctx.rotate(-.11+side*.035);ctx.globalAlpha=active*.82;
  // Each impact contributes its own torn layer of black and red ink. The cuts stay behind.
  const len=hit*178;
  brush(ctx,[[-len*.52,10],[-len*.28,-5],[0,5],[len*.2,-6],[len*.62,0]],[2,16,29,15,1],'#d01517');
  brush(ctx,[[-len*.56,7],[-len*.32,-4],[0,3],[len*.31,-3],[len*.60,1]],[1,9,18,8,1],'#070304');
  for(let j=0;j<3;j++){
   const dy=(j-1)*9,xx=-len*.46+j*9;
   brush(ctx,[[xx,dy-3],[xx+len*.3,dy+3],[xx+len*.75,dy-4],[xx+len*.95,dy]],[.8,2.4,1.2,.3],j%2?'#b80f13':'#ee2c23');
  }
  // Local, angular branching fractures tear upward and downward from the stamp.
  let fiss=hit*132;
  for(const sign of [-1,1]){
   const p=[[0,0],[side*13,sign*fiss*.2],[-side*5,sign*fiss*.4],[side*23,sign*fiss*.63],[side*7,sign*fiss]];
   brush(ctx,p,[10,9,6,3,1],'#a41419');
   brush(ctx,p,[4,4,3,1.5,.3],'#080304');
   const branch=[[side*13,sign*fiss*.2],[side*46,sign*fiss*.38],[side*61,sign*fiss*.55]];
   brush(ctx,branch,[2.4,2,.2],'#bc2623');
  }
  ctx.restore();
  const burst=fade(0,65,140,390,u);
  if(burst>0){
   ctx.save();ctx.translate(x,y);ctx.globalAlpha=burst*.75;
   for(const z of stampBursts[i]){
    ctx.save();ctx.rotate(z.angle);
    let travel=smooth(0,390,u)*z.speed;
    brush(ctx,[[travel,0],[travel+z.len*.26,z.bend*.24],[travel+z.len*.65,z.bend*.6],[travel+z.len,z.bend]],[z.width*.6,z.width,z.width*.4,.25],z.width>6?'#090305':'#ed211e');
    ctx.restore();
   }ctx.restore();
   ctx.globalAlpha=burst*.48;bloom(x,y,82,[[0,'#ffac8066'],[.2,'#e8301e5c'],[.5,'#bd11152c'],[1,'#c3111400']]);ctx.globalAlpha=1;
  }
 }
}
function characters(t){
 const endFade=1-smooth(4660,5140,t);
 for(let i=0;i<stamps.length;i++){
  const st=stamps[i],u=t-st.time;if(u<0)continue;
  const a=smooth(0,110,u)*endFade,drop=1-smooth(0,190,u),split=smooth(4420,4840,t);
  if(a<=0)continue;
  ctx.save();ctx.translate(st.x,st.y-12*drop);ctx.rotate(st.angle);ctx.scale(st.size*(1+.20*drop),st.size*(1+.20*drop));ctx.globalAlpha=a;
  const w=178,h=178,img=stampImages[i];
  // A subtle single-glyph split at its own impact, then the full-width final separation.
  const local=smooth(55,160,u),gap=local*2.1+split*25;
  ctx.save();ctx.translate(-split*8,-gap);ctx.drawImage(img,0,0,img.width,img.height*.5,-w/2,-h/2,w,h*.5);ctx.restore();
  ctx.save();ctx.translate(split*10,gap);ctx.drawImage(img,0,img.height*.5,img.width,img.height*.5,-w/2,0,w,h*.5);ctx.restore();
  ctx.restore();
 }
}
function whiteCut(t){
 let prog=smooth(4350,4580,t),a=fade(4340,4440,4620,5020,t);if(a<=0)return;
 const tip=lerp(-130,985,prog);ctx.save();ctx.translate(0,250);ctx.rotate(-.013);ctx.globalAlpha=a;
 ctx.shadowColor='#f72a28';ctx.shadowBlur=22;
 polygon(ctx,[[-130,-5],[100,-17],[320,-10],[tip,-3],[tip+23,0],[tip,8],[320,12],[98,15],[-130,5]],'#a70b0d');
 ctx.shadowBlur=0;
 ctx.save();ctx.beginPath();ctx.rect(-150,-150,tip+150,300);ctx.clip();
 for(const s of scratches){
  const y=s.y*.5,x=s.x+70,len=s.len*(1.2+prog);let thickness=s.thick*(1.1+prog*.4);
  polygon(ctx,[[x,y],[x+len*.23,y-thickness*.65],[x+len,y+s.slope*len],[x+len*.6,y+thickness],[x+len*.12,y+thickness*.3]],s.d<.23?'#ff4d43':'#fffcf5');
 }
 polygon(ctx,[[-120,-9],[117,-15],[303,-9],[tip,0],[303,13],[118,9],[-120,13]],'#fffaf4');
 stroke(ctx,-130,1,tip,1,'#ff251d',3.7);
 stroke(ctx,-130,1,tip,1,'#fff3e7',1.2);
 ctx.restore();
 let dotCount=Math.floor(65*prog);
 for(let i=0;i<dotCount;i++){let f=flakes[i],x=-45+i*14.2+Math.sin(f.k)*5,y=Math.sin(f.k+t*.04)*4;
  ctx.fillStyle=i%5===0?'#ff4139':'#fff9ef';ctx.fillRect(x,y,f.w+1.4,f.w);}
 ctx.restore();
}
function impact(t){
 let a=fade(4430,4520,4770,5190,t),dt=Math.max(0,(t-4450)/1000);
 if(a){
  ctx.save();ctx.globalAlpha=a;
  for(let i=0;i<flakes.length;i++){let f=flakes[i],r=f.r*.19+dt*f.v,x=400+Math.cos(f.a)*r,y=250+Math.sin(f.a)*r;
   let l=f.len*(1+dt*2);stroke(ctx,x,y,x-Math.cos(f.a)*l,y-Math.sin(f.a)*l,i%3===0?'#fffcf4':'#f12623',f.w*(1-.5*dt));}
  ctx.restore();
 }
 const flash=fade(4450,4490,4520,4800,t);
 if(flash>0){ctx.globalAlpha=flash*.70;bloom(400,250,260+smooth(4450,4800,t)*300,[[0,'#fffdf8'],[.12,'#ffcec5cc'],[.34,'#ec22194a'],[1,'#ff312500']]);ctx.globalAlpha=1}
}
function finalInk(t){
 let a=smooth(TA-150,TA+600,t);if(!a)return;
 ctx.save();ctx.translate(400,250);ctx.rotate(-.12);ctx.globalAlpha=a*.35;
 // Two broad ink arcs flank the final card without covering the name.
 for(let side of [-1,1]){ctx.save();ctx.scale(side,1);ctx.beginPath();ctx.ellipse(0,0,186,165,0,-1.25,.82);ctx.strokeStyle='#8d2023';ctx.lineWidth=11;ctx.stroke();ctx.beginPath();ctx.ellipse(0,0,198,175,0,-1.08,.35);ctx.strokeStyle='#bd3a34';ctx.lineWidth=2.8;ctx.stroke();ctx.restore()}
 ctx.restore();
}
function render(ms){
 const t=clamp(ms/D)*D;
 ctx.setTransform(2,0,0,2,0,0);ctx.globalAlpha=1;background(t);inkPressure(t);inkBand(t);fractures(t);characters(t);whiteCut(t);impact(t);finalInk(t);
 quote.style.opacity=fade(120,450,2520,2770,t).toFixed(3);q2.style.opacity=smooth(1370,1710,t).toFixed(3);
 title.style.opacity=smooth(TA,TA+420,t).toFixed(3);title.style.transform='translateY(-50%) scale('+lerp(.94,1,smooth(TA,TA+540,t))+')';
 seek.value=String(t);time.textContent=(t/1000).toFixed(1)+' / 7.6초';
}
let pos=0,playing=false,origin=0,raf=0,prior=-999;
function stop(){playing=false;cancelAnimationFrame(raf);btn.textContent='연출 재생'}
function tick(now){if(!playing)return;pos=Math.min(D,now-origin);if(now-prior>32||pos===D){render(pos);prior=now}if(pos<D&&root.isConnected)raf=requestAnimationFrame(tick);else stop()}
function start(reset=false){if(reset||pos===D)pos=0;cancelAnimationFrame(raf);playing=true;origin=performance.now()-pos;prior=-999;btn.textContent='일시정지';raf=requestAnimationFrame(tick)}
btn.addEventListener('click',()=>playing?stop():start());again.addEventListener('click',()=>start(true));seek.addEventListener('input',()=>{stop();pos=Number(seek.value);render(pos)});
render(1650);seek.value='0';time.textContent='0.0 / 7.6초';
return {render, dispose(){stop();}};
})();

  }},
  "curian": {duration:7600, rootId:"curian-fluid-charge", html:"<div id=\"curian-fluid-charge\">\n  <div class=\"ct-stage\" aria-label=\"큐리안 각성 연출 미리보기\">\n    <canvas width=\"1600\" height=\"1000\" role=\"img\" aria-label=\"세 개의 중장갑 앵커가 차례로 지면에 꽂히고 청색 돌진이 황금색으로 변해 순간 정지 후 화면을 관통하는 연출\"></canvas>\n    <div class=\"ct-quote\"><div>가자, 허밋,</div><div>우리가 안식에 들 땅을<br>지키기 위해.</div></div>\n    <div class=\"ct-title\"><div class=\"ct-rarity\">ULTIMATE RARE</div><div class=\"ct-ko\">큐리안</div><div class=\"ct-rule\"></div><div class=\"ct-en\">CURIAN</div></div>\n  </div>\n  <div class=\"viz-row ct-controls\">\n    <button type=\"button\" class=\"btn btn-primary ct-play\">연출 재생</button><button type=\"button\" class=\"btn ct-restart\">다시 재생</button>\n    <output class=\"text-small tabular-nums ct-time\">0.0 / 7.6초</output>\n  </div>\n  <input class=\"form-range ct-seek\" type=\"range\" min=\"0\" max=\"7600\" step=\"10\" value=\"0\" aria-label=\"큐리안 연출 재생 위치\">\n</div>", css:"\n#curian-fluid-charge .ct-stage{position:relative;width:100%;aspect-ratio:8/5;overflow:hidden;isolation:isolate;container-type:inline-size;background:#080d19;color:#f2f7ff}\n#curian-fluid-charge canvas{display:block;position:absolute;inset:0;width:100%;height:100%}\n#curian-fluid-charge .ct-quote,#curian-fluid-charge .ct-title{position:absolute;left:4%;right:4%;top:50%;text-align:center;transform:translateY(-50%);pointer-events:none}\n#curian-fluid-charge .ct-quote{font-size:clamp(15px,4.6cqw,45px);line-height:1.48;font-weight:760;letter-spacing:.025em;text-shadow:0 2px 7px #030711,0 0 16px #08101d,0 0 22px #7eb8ec;color:#f6faff}\n#curian-fluid-charge .ct-quote>div+div{font-size:.84em;line-height:1.44;margin-top:1.2cqw}\n#curian-fluid-charge .ct-title{opacity:0;color:#fff;font-weight:800;text-shadow:0 2px 8px #101015,0 0 22px #f8bc58}\n#curian-fluid-charge .ct-rarity{font-size:clamp(9px,1.55cqw,16px);letter-spacing:.45em;padding-left:.45em;color:#f2dfb5;font-weight:500}\n#curian-fluid-charge .ct-ko{font-size:clamp(22px,8.2cqw,78px);letter-spacing:.19em;padding-left:.19em;line-height:1.18;margin:1.4cqw 0 1.6cqw}\n#curian-fluid-charge .ct-rule{height:1px;width:60%;margin:0 auto;background:linear-gradient(90deg,transparent,#b7904c,#fff4ce,#b7904c,transparent);box-shadow:0 0 7px #e7ac4a}\n#curian-fluid-charge .ct-en{font-size:clamp(10px,1.75cqw,16px);letter-spacing:.4em;padding-left:.4em;margin-top:2cqw;color:#ddc7a1;font-weight:500}\n#curian-fluid-charge .ct-controls{margin:12px 0 6px}\n#curian-fluid-charge .ct-time{margin-left:auto;white-space:nowrap}\n", mount(shadow){

return (()=>{
'use strict';
const root=shadow.getElementById('curian-fluid-charge'),cv=root.querySelector('canvas'),g=cv.getContext('2d'),quote=root.querySelector('.ct-quote'),q2=quote.children[1],title=root.querySelector('.ct-title'),btn=root.querySelector('.ct-play'),again=root.querySelector('.ct-restart'),seek=root.querySelector('.ct-seek'),time=root.querySelector('.ct-time');
const W=800,H=500,D=7600,TA=5350,TAU=Math.PI*2;
const clamp=x=>Math.max(0,Math.min(1,x)),smooth=(a,b,x)=>{let f=clamp((x-a)/(b-a));return f*f*(3-2*f)},fade=(a,b,c,d,t)=>smooth(a,b,t)*(1-smooth(c,d,t)),lerp=(a,b,t)=>a+(b-a)*t,easeOut=x=>1-Math.pow(1-clamp(x),3);
let seed=53981;const rng=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296),rand=(a,b)=>lerp(a,b,rng());
const swords=[{x:198,y:391,a:-.40,at:880,s:.92},{x:400,y:387,a:-.23,at:1430,s:1.08},{x:601,y:400,a:-.35,at:1980,s:1.0}];
const chips=swords.map(()=>Array.from({length:22},()=>({a:rand(-Math.PI,-.03),v:rand(65,310),s:rand(2,10),r:rand(0,TAU),w:rand(.6,1.5)})));
const sparks=Array.from({length:86},()=>({a:rand(-2.8,2.8),v:rand(70,690),r:rand(.6,2.9),l:rand(8,42),k:rand(0,TAU)}));
const streams=Array.from({length:48},()=>({y:rand(-145,145),l:rand(65,360),w:rand(.8,7.6),phase:rand(0,TAU),offset:rand(0,490)}));
const flameWaves=Array.from({length:17},(_,i)=>({phase:rand(0,TAU),y:rand(-1,1),len:rand(220,650),w:rand(8,43),speed:rand(.4,1.4),x:rand(0,360),band:i%3}));
const thrustDebris=Array.from({length:27},()=>({x:rand(0,1),y:rand(.1,1),s:rand(3,14),phase:rand(0,TAU),v:rand(70,230)}));
const dust=Array.from({length:35},()=>({x:rand(0,800),y:rand(360,470),r:rand(15,47),a:rand(.04,.17)}));
const snow=Array.from({length:62},()=>({x:rand(0,850),y:rand(0,540),v:rand(15,90),s:rand(.5,1.9),a:rand(.08,.4)}));
function poly(p,c,st,w=1){g.fillStyle=c;g.beginPath();p.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));g.closePath();g.fill();if(st){g.strokeStyle=st;g.lineWidth=w;g.stroke()}}
function line(a,b,c,d,col,w){g.strokeStyle=col;g.lineWidth=w;g.beginPath();g.moveTo(a,b);g.lineTo(c,d);g.stroke()}
function arc(x,y,rx,ry,a,b,c,w){g.strokeStyle=c;g.lineWidth=w;g.beginPath();g.ellipse(x,y,Math.max(.1,rx),Math.max(.1,ry),0,a,b);g.stroke()}
function bloom(x,y,r,stops){let z=g.createRadialGradient(x,y,0,x,y,r);stops.forEach(([p,c])=>z.addColorStop(p,c));g.fillStyle=z;g.fillRect(x-r,y-r,2*r,2*r)}
function background(t){
 const gold=fade(3710,3990,4650,5200,t);
 let z=g.createRadialGradient(400,235,12,400,250,490);z.addColorStop(0,gold?'#3f291b':'#192b45');z.addColorStop(.5,gold?'#1c140e':'#0b1627');z.addColorStop(1,'#04070d');g.fillStyle=z;g.fillRect(0,0,W,H);
 if(gold>0){g.globalAlpha=gold*.38;bloom(530,230,520,[[0,'#ffb741'],[.28,'#db682d75'],[.75,'#732b1409'],[1,'#6b271200']]);g.globalAlpha=1}
 // A restrained, low horizon helps the three impacts read as planted blades.
 g.globalAlpha=.58;poly([[0,368],[120,356],[287,369],[410,356],[570,367],[686,357],[800,367],[800,500],[0,500]],'#09101b');g.globalAlpha=1;
 for(let j=0;j<4;j++){g.globalAlpha=.12;line(0,389+j*j*8,W,389+j*j*8,'#6687b1',.8)}
 for(let i=-3;i<8;i++){g.globalAlpha=.10;line(400+i*56,363,400+i*250,500,'#6687b1',.8)}
 for(let d of dust){g.globalAlpha=d.a*.31;bloom(d.x,d.y,d.r,[[0,'#8b9aad8b'],[1,'#687f9d00']])}
 for(let s of snow){let x=(s.x+t*s.v/1000)%900-50,y=(s.y+t*s.v*.22/1000)%540-25;g.globalAlpha=s.a;line(x,y,x+s.s*3,y+s.s*.6,'#8badce',s.s)}
 g.globalAlpha=1;
}
// Industrial penetrator: piston, armoured guide sleeve, central hydraulic ram and tapered impact head.
function blade(x,y,angle,size,alpha,k){
 g.save();g.translate(x,y);g.rotate(angle);g.scale(size,size);g.globalAlpha=alpha;
 const steel=g.createLinearGradient(-39,0,39,0);steel.addColorStop(0,'#121927');steel.addColorStop(.17,'#79899b');steel.addColorStop(.29,'#ced5dc');steel.addColorStop(.45,'#495365');steel.addColorStop(.59,'#202936');steel.addColorStop(.77,'#a5b1bd');steel.addColorStop(1,'#343d4c');
 const armor=g.createLinearGradient(-44,0,44,0);armor.addColorStop(0,'#0b1019');armor.addColorStop(.29,'#3c4454');armor.addColorStop(.51,'#111824');armor.addColorStop(.78,'#505e70');armor.addColorStop(1,'#1b202b');
 const bevel=g.createLinearGradient(-27,0,27,0);bevel.addColorStop(0,'#7d8c9d');bevel.addColorStop(.21,'#e2e7e9');bevel.addColorStop(.48,'#514c58');bevel.addColorStop(.66,'#afbac6');bevel.addColorStop(.9,'#e7e9e7');bevel.addColorStop(1,'#667484');
 const bronze=g.createLinearGradient(-15,0,15,0);bronze.addColorStop(0,'#58371f');bronze.addColorStop(.43,'#e4c186');bronze.addColorStop(.65,'#ffedb6');bronze.addColorStop(1,'#7a5638');
 // Top actuator is a capped telescopic cylinder, not a hilt.
 poly([[-13,-286],[-13,-274],[-16,-266],[-16,-234],[16,-234],[16,-266],[13,-274],[13,-286],[7,-292],[-7,-292]],armor,'#64717e',1);
 poly([[-15,-267],[15,-267],[15,-260],[-15,-260]],steel,'#222936',.8);
 poly([[-11,-260],[-11,-217],[11,-217],[11,-260]],steel,'#141c29',1.2);
 poly([[-13,-245],[13,-245],[13,-237],[-13,-237]],bronze,'#e6c290',.75);
 // Exposed luminous energy cartridge behind the load-bearing sleeve.
 poly([[-8,-235],[-8,-211],[-14,-205],[14,-205],[8,-211],[8,-235]],'#5e2946','#c5a2af',.75);
 g.save();g.shadowColor='#cc3c84';g.shadowBlur=11;
 poly([[-5,-233],[-6,-213],[0,-207],[6,-213],[5,-233]],'#e97aab');
 line(-2,-231,-2,-213,'#ffe7ef',1.35);g.restore();
 poly([[-18,-207],[18,-207],[20,-198],[-20,-198]],bronze,'#b6a080',.9);
 // Long slotted force housing and a solid, wide pointed ram.
 poly([[-23,-203],[-37,-190],[-39,-153],[-34,-92],[-20,-52],[0,9],[20,-52],[34,-92],[39,-153],[37,-190],[23,-203]],armor,'#0a1017',2);
 poly([[-18,-198],[18,-198],[29,-171],[25,-108],[13,-62],[0,9],[-13,-62],[-25,-108],[-29,-171]],bevel,'#727d88',1.2);
 poly([[-11,-185],[11,-185],[16,-163],[14,-112],[7,-79],[0,-56],[-7,-79],[-14,-112],[-16,-163]],'#182231','#354252',1);
 poly([[-6,-176],[6,-176],[8,-119],[0,-97],[-8,-119]],'#313b48');
 // Parallel structural rails split apart around the ram; they run lengthwise, never form a crossguard.
 for(let side of [-1,1]){g.save();g.scale(side,1);
  poly([[20,-196],[34,-218],[44,-211],[44,-183],[40,-150],[32,-111],[18,-73],[21,-110],[27,-157],[25,-179]],armor,'#131921',1.25);
  poly([[34,-218],[44,-211],[44,-183],[40,-150],[32,-111],[18,-73],[24,-111],[33,-166],[34,-192]],steel,'#77818d',.7);
  line(36,-204,35,-176,'#a0aeb7',1.2);
  poly([[28,-181],[34,-186],[33,-166],[28,-155]],'#8b344d','#b76f80',.55);
  for(let j=0;j<3;j++){let yy=-148+j*8;line(20,yy,26,yy-6,'#111923',2.7);line(20,yy+.9,26,yy-5.1,'#8b97a3',.65)}
  g.restore();}
 poly([[-21,-92],[-15,-52],[0,9],[15,-52],[21,-92],[10,-74],[0,-60],[-10,-74]],bevel,'#404b56',.8);
 line(0,-58,0,3,'#e8d9dc',1.5);
 for(const [bx,by] of [[-19,-191],[19,-191],[-22,-116],[22,-116],[-13,-201],[13,-201]]){
  g.beginPath();g.arc(bx,by,2.1,0,TAU);g.fillStyle='#0b1018';g.fill();g.strokeStyle='#9c9da3';g.lineWidth=.7;g.stroke();
 }
 if(k>0){g.save();g.globalAlpha=alpha*k*.88;g.shadowColor='#ff7b6b';g.shadowBlur=18;
  line(-33,-168,-23,-104,'#fdd5c1',2.8);line(33,-168,23,-104,'#ff9d89',2.5);
  line(0,-55,0,9,'#fff6d5',3);g.restore()}
 g.restore();
}
function impact(st,i,t){
 const u=(t-st.at)/1000;if(u<0)return;
 const a=fade(0,.028,.14,.77,u),ring=fade(0,.05,.12,.78,u),step=smooth(0,.78,u);
 if(ring){g.save();g.globalAlpha=ring*.78;arc(st.x,st.y,10+85*step,4+23*step,0,TAU,'#e0f0ff',2.4);arc(st.x,st.y,7+55*step,3+12*step,0,TAU,'#ffb97a',1.6);g.restore()}
 if(a){g.save();g.globalCompositeOperation='lighter';g.globalAlpha=a*.62;
  for(let j=0;j<9;j++){let ang=-2.95+j*.33,dist=35+155*step,dx=Math.cos(ang)*dist,dy=Math.sin(ang)*dist;poly([[st.x-3,st.y+2],[st.x+dx*.69-4,st.y+dy*.69],[st.x+dx,st.y+dy],[st.x+dx*.73+5,st.y+dy*.73]],j%3===0?'#ffe5af':'#ec5b48');}
  g.restore();g.globalAlpha=a*.96;bloom(st.x,st.y,105+110*step,[[0,'#fffaf0'],[.17,'#ffd4aabb'],[.45,'#fa543a44'],[1,'#f8832a00']]);g.globalAlpha=1}
 let fadeCrack=smooth(0,.13,u)*(1-smooth(2.25,2.68,u));
 if(fadeCrack){g.save();g.globalAlpha=fadeCrack*.6;for(let j=0;j<6;j++){let r=TAU*j/6+.2*i,x=st.x+Math.cos(r)*30,y=st.y+Math.sin(r)*10,x2=st.x+Math.cos(r+.18)*60,y2=st.y+Math.sin(r+.18)*17;line(st.x,st.y,x,y,'#cba076',1.3);line(x,y,x2,y2,'#778997',.9)}g.restore()}
 const pa=fade(0,.04,.27,1.05,u);
 if(pa>0){g.save();g.globalAlpha=pa;
  chips[i].forEach((d,j)=>{const x=st.x+Math.cos(d.a)*d.v*u,y=st.y+Math.sin(d.a)*d.v*u+260*u*u;g.save();g.translate(x,y);g.rotate(d.r+u*3);poly([[-d.s*.9,0],[d.s*.4,-d.s*.7],[d.s*.9,d.s*.3],[-d.s*.2,d.s*.6]],j%4===0?'#e9a674':'#66717e','#b3a18d55',.65);g.restore()});
  g.restore()
 }
}
function fallingSwords(t){
 swords.forEach((st,i)=>{
  const hit=3260+i*170,fadeAway=1-smooth(hit,hit+210,t);
  const a=st.at;const u=(t-a)/1000,drop=smooth(a-330,a,t),distance=(1-drop)*510;
  if(t<a-330||fadeAway<=0)return;let x=st.x-Math.sin(-st.a)*distance,y=st.y-Math.cos(st.a)*distance;
  if(t<a){const b=fade(a-330,a-250,a-45,a,t);g.save();g.globalAlpha=b*.84;g.shadowColor='#f68a47';g.shadowBlur=14;
   line(x-Math.sin(-st.a)*270,y-Math.cos(st.a)*270,x,y,'#ffefe1',3.1);
   line(x-Math.sin(-st.a)*320-12,y-Math.cos(st.a)*320,x-12,y,'#e85a4b',2.3);g.restore()}
  const shake=u<0?0:Math.sin(u*63)*Math.exp(-u*15)*.025;if(u>=0)y+=7*Math.exp(-u*13)*Math.sin(Math.min(1,u*18)*Math.PI*.5);
  blade(x,y,st.a+shake,st.s,fadeAway*smooth(a-330,a-210,t),fade(a,a+50,a+125,a+360,t));
  impact(st,i,t);
 });
}
function chargeState(t){
 // Accelerating blue charge, a short recoil/hold at 510px, then a forceful golden follow-through.
 const start=2980,contact=3710,hold=3990,end=4600;
 if(t<start||t>end+260)return null;
 let x;
 if(t<contact){let q=clamp((t-start)/(contact-start));x=lerp(-170,510,q*q*(.76+.24*q));}
 else if(t<hold){let u=(t-contact)/(hold-contact);x=510-11*Math.sin(u*Math.PI);}
 else{x=lerp(510,1210,easeOut((t-hold)/(end-hold)));}
 return {x,y:237,hot:smooth(contact-80,contact+130,t),stop:t>=contact&&t<hold,alpha:fade(start,start+140,end,end+260,t),flight:clamp((t-start)/(end-start))};
}
function mix(a,b,p){let r=a.match(/.{2}/g).map((n,i)=>Math.round(lerp(parseInt(n,16),parseInt(b.match(/.{2}/g)[i],16),p)));return 'rgb('+r.join(',')+')'}
function palette(hot){return {rim:mix('64d8ff','ffd743',hot),body:mix('2878fa','ffb529',hot),center:mix('f0fdff','fffbe2',hot),dark:mix('192682','7c3313',hot),point:hot>.5?'#ee3928':'#167fff',halo:hot>.5?'rgba(255,137,18,.27)':'rgba(39,116,255,.3)',end:hot>.5?'#ffb82c00':'#338eff00'}}
function curvedTrail(x,y,length,width,style,alpha,offset=0){
 g.save();g.globalAlpha=alpha;g.translate(x,y+offset);g.beginPath();
 g.moveTo(-length,0);g.bezierCurveTo(-length*.72,-width*.68,-length*.34,-width*1.1,0,-width*.08);g.quadraticCurveTo(width*.38,0,0,width*.12);g.bezierCurveTo(-length*.35,width*.65,-length*.76,width*.5,-length,0);g.closePath();g.fillStyle=style;g.fill();g.restore()
}
// A broad, irregular pressure cone follows the moving impact nose. This is a travelling rush,
 // not a thin stationary beam. Layered torn ribbons and a heavy ground wake make its mass legible.
// Small pre-rendered, feather-edged procedural energy textures. Fine anisotropic turbulence
// provides the irregular long streaks without stacking opaque geometric shapes at run time.
function hash(ix,iy,k){let h=Math.imul(ix+113,374761393)^Math.imul(iy+17,668265263)^Math.imul(k+19,1597334677);h=Math.imul(h^(h>>>13),1274126177);return ((h^(h>>>16))>>>0)/4294967295}
function noise(x,y,k){
 let ix=Math.floor(x),iy=Math.floor(y),fx=x-ix,fy=y-iy;
 fx=fx*fx*(3-2*fx);fy=fy*fy*(3-2*fy);
 return lerp(lerp(hash(ix,iy,k),hash(ix+1,iy,k),fx),lerp(hash(ix,iy+1,k),hash(ix+1,iy+1,k),fx),fy)
}
const palettes={
 blue:[[10,18,65],[26,63,191],[47,131,255],[113,212,255],[243,255,255]],
 gold:[[96,23,5],[229,70,14],[255,160,21],[255,225,78],[255,255,222]],
 dust:[[22,28,43],[49,57,82],[108,112,134],[173,178,189],[225,230,236]]
};
function makeFlowSprite(k){
 const sw=448,sh=192,canvases={};
 for(const key of Object.keys(palettes)){
  const c=document.createElement('canvas');c.width=sw;c.height=sh;const cx=c.getContext('2d');canvases[key]={c,cx,data:cx.createImageData(sw,sh)};
 }
 for(let iy=0;iy<sh;iy++)for(let ix=0;ix<sw;ix++){
  let q=(ix+.5)/sw,y=((iy+.5)/sh-.5)*2;
  // The envelope is wider in the turbulent wake than at the luminous nose.
  const long=noise(q*5,y*9,k);
  const warp=y+(noise(q*4.3,y*4.6,k+12)-.5)*.25*(1-q)+Math.sin(q*12+k)*.09*(1-q);
  const n=.53*noise(q*5.8,warp*22,k+1)+.27*noise(q*13,warp*48,k+2)+.13*noise(q*33,warp*91,k+3)+.07*noise(q*73,warp*135,k+4);
  const width=(.18+.86*Math.sin(Math.PI*Math.pow(q,.86))**.48)*(.78+.5*long);
  const dist=Math.abs(warp)/Math.max(.05,width);
  const edge=1-smooth(.29,.97,dist+(n-.5)*.40);
  const envelope=smooth(0,.40,q)*(1-smooth(.93,.998,q))*(.48+.52*q);
  const strand=smooth(.24,.85,n);
  const fine=smooth(.57,.86,noise(q*9.5,warp*61,k+6));
  const core=Math.exp(-Math.pow(warp/(.10+.16*(1-q)),2)*1.25);
  const density=clamp(edge*envelope*(.27+strand*.80+fine*.21+core*.36));
  const luminance=clamp(.08+n*.78+fine*.21+core*(.13+.21*q));
  const accent=smooth(.58,.82,noise(q*5.5,warp*16,k+9))*(1-smooth(.12,.6,core));
  for(const key of Object.keys(palettes)){
   let dat=canvases[key].data.data,i=(iy*sw+ix)*4,values=palettes[key],v=clamp(luminance+(key==='dust'?-0.24:0)-(key==='gold'?accent*.12:0))*4,j=Math.min(3,Math.floor(v)),r=v-j;
   for(let z=0;z<3;z++)dat[i+z]=Math.round(lerp(values[j][z],values[j+1][z],r));
   // A restrained fiery red fringe rather than solid red stripes.
   if(key==='gold'&&accent>0){dat[i]=Math.round(lerp(dat[i],248,accent*.54));dat[i+1]=Math.round(lerp(dat[i+1],50,accent*.45));dat[i+2]=Math.round(lerp(dat[i+2],12,accent*.32))}
   dat[i+3]=Math.round(255*density*(key==='dust'?.77:1));
  }
 }
 for(const v of Object.values(canvases))v.cx.putImageData(v.data,0,0);
 return Object.fromEntries(Object.entries(canvases).map(([k,v])=>[k,v.c]));
}
const flowTextures=[makeFlowSprite(1),makeFlowSprite(7)];
function plume(x,y,length,height,hot,alpha,variant=0,tilt=0,dust=false){
 if(alpha<=.002)return;
 g.save();g.translate(x,y);g.rotate(tilt);g.imageSmoothingEnabled=true;
 const im=flowTextures[variant%2];
 if(dust){g.globalAlpha=alpha;g.drawImage(im.dust,-length*.96,-height/2,length,height)}
 else{
  if(hot<.998){g.globalAlpha=alpha*(1-hot);g.drawImage(im.blue,-length*.96,-height/2,length,height)}
  if(hot>.002){g.globalAlpha=alpha*hot;g.drawImage(im.gold,-length*.96,-height/2,length,height)}
 }
 g.restore();
}
function pressureRib(x,y,rx,ry,col,alpha,width){
 // Soft-edged pressure bows fade into air at both ends instead of looking like rings.
 g.save();g.globalAlpha=alpha;
 let z=g.createLinearGradient(x,y-ry,x,y+ry);
 z.addColorStop(0,'#ffffff00');z.addColorStop(.21,col);z.addColorStop(.48,col);z.addColorStop(.79,col);z.addColorStop(1,'#ffffff00');
 g.strokeStyle=z;g.lineCap='round';
 g.beginPath();g.moveTo(x-rx*.68,y-ry);
 g.bezierCurveTo(x+rx*.79,y-ry*.58,x+rx*.83,y+ry*.59,x-rx*.68,y+ry);
 g.lineWidth=width*3.4;g.globalAlpha=alpha*.13;g.stroke();
 g.lineWidth=width*1.6;g.globalAlpha=alpha*.30;g.stroke();
 g.lineWidth=width;g.globalAlpha=alpha*.67;g.stroke();g.restore();
}
function streak(x,y,len,dy,bend,color,alpha,width){
 if(alpha<.005)return;
 g.save();g.globalAlpha=alpha;let z=g.createLinearGradient(x-len,y+dy,x,y);z.addColorStop(0,'#ffffff00');z.addColorStop(.36,color);z.addColorStop(.78,color);z.addColorStop(1,'#ffffff00');
 g.strokeStyle=z;g.lineCap='round';g.beginPath();g.moveTo(x-len,y+dy);
 g.bezierCurveTo(x-len*.64,y+dy*.54+bend,x-len*.28,y+bend*.23,x,y);
 g.lineWidth=width*2.8;g.globalAlpha=alpha*.16;g.stroke();
 g.lineWidth=width;g.globalAlpha=alpha;g.stroke();g.restore();
}
function drawCharge(t){
 const s=chargeState(t);if(!s)return;
 const {x,y,hot,stop,alpha}=s,p=palette(hot),release=smooth(3990,4140,t);
 const tt=stop?3710:t>=3990?t-280:t,phase=tt*.009;
 const w=lerp(98,139,hot)*(1+.13*release),trail=stop?470:620+170*release;
 g.save();g.globalAlpha=alpha;
 bloom(x-78,y,239,[[0,p.halo],[.44,p.halo],[1,p.end]]);
 g.globalCompositeOperation='screen';
 // Multiple offset, translucent textures produce rolling light and atmospheric wake.
 plume(x-13,y,trail*1.05,w*2.75,hot,alpha*.83,0,Math.sin(phase)*.027);
 plume(x-55,y-28+Math.sin(phase*.8)*7,trail*.88,w*1.85,hot,alpha*.56,1,.08);
 plume(x-35,y+29+Math.sin(phase*.63+3)*8,trail*.96,w*1.79,hot,alpha*.60,1,-.07);
 plume(x-90+Math.sin(phase*1.1)*41,y,trail*.78,w*1.32,hot,alpha*.68,1,0);
 // The high-energy centre is a tapered, textured stream, not an opaque arrow shape.
 plume(x+30,y,trail*.81,w*.85,hot,alpha,0,0);
 plume(x+22,y,trail*.70,w*.53,hot,alpha*.87,1,Math.sin(phase*.8)*.012);
 plume(x+36,y,trail*.51,w*.24,hot,alpha*.91,0,0);
 // Hot head and white core gradually merge with the wake.
 g.globalAlpha=alpha*.62;
 bloom(x+12,y,hot>.5?130:103,[[0,hot>.5?'#ffdc546a':'#afeaff6d'],[.25,hot>.5?'#ffbb3a49':'#499fff39'],[.67,hot>.5?'#fa6c1319':'#245cff1d'],[1,'#00000000']]);
 g.save();g.translate(x-30,y);g.scale(1.7,.44);g.globalAlpha=alpha*.82;
 bloom(0,0,83,[[0,hot>.5?'#ffed8cb8':'#b5efffc4'],[.20,hot>.5?'#ffd45291':'#6dc8ff91'],[.57,hot>.5?'#ff8e2838':'#438bff3d'],[1,'#00000000']]);g.restore();
 g.globalAlpha=alpha*.88;
 bloom(x+27,y,hot>.5?57:45,[[0,'#fffffff2'],[.14,hot>.5?'#fffab2d9':'#dcfaffcc'],[.45,hot>.5?'#ffb13366':'#41a8ff66'],[1,'#00000000']]);
 streak(x+45,y,trail*.6,Math.sin(phase)*8,5,p.center,alpha*.91,hot>.5?8:7);
 streak(x+33,y-11,trail*.5,-15,-7,p.rim,alpha*.68,3.2);
 streak(x+30,y+14,trail*.53,14,6,p.rim,alpha*.73,4.2);
 // Wispy speed lines and backdraft: thin, graded, round-ended curves.
 for(let i=0;i<streams.length;i++){
  const k=streams[i],f=((tt-2980)*(.85+i*.018)+k.offset)%690;
  const px=x-16-f,py=y+k.y*(hot>.5?1.10:1)+Math.sin(phase*.8+k.phase)*7;
  const op=alpha*(.18+.62*Math.cos(k.phase+tt*.002)**2)*(1-clamp(Math.abs(k.y)/200));
  const col=hot>.5?(i%8===0?p.point:i%3===0?p.center:p.rim):(i%4===0?p.center:p.rim);
  streak(px,py,k.l*1.13,k.y*.21,Math.sin(k.phase+phase)*16,col,op,Math.max(.7,k.w*.43));
 }
 // Thin luminous particles, rather than diamond polygons.
 for(let i=0;i<24;i++){
  const k=streams[i],ph=(tt*(.58+i*.019)+k.offset)%455,px=x-28-ph,py=y+k.y*.87+Math.sin(ph*.018+k.phase)*12;
  const op=alpha*(.23+.70*Math.sin(k.phase+tt*.002)**2)*(1-ph/550);
  g.globalAlpha=op;g.fillStyle=i%5===0?p.rim:p.center;g.beginPath();g.ellipse(px,py,2.3+k.w*.45,.7+k.w*.15,-.10,0,TAU);g.fill();
 }
 pressureRib(x-70,y,45,w*1.12,p.rim,alpha*.57,2.7);
 pressureRib(x-157,y,76,w*1.39,p.body,alpha*.32,4.2);
 if(release>.05)pressureRib(x-255,y,95,w*1.53,p.rim,alpha*.2,3.2);
 g.globalCompositeOperation='source-over';
 // The kicked-up ground wake is a drifting smoky texture with soft edges.
 plume(x-42,360,540,105,hot,alpha*.70,1,.04,true);
 plume(x-95,388,440,73,hot,alpha*.56,0,-.025,true);
 g.globalCompositeOperation='screen';
 plume(x-43,352,465,62,hot,alpha*.35,1,.03);
 for(let i=0;i<thrustDebris.length;i++){
  let d=thrustDebris[i],p0=(tt*.0013*d.v+d.x*400)%530,px=x-95-p0,py=364-56*d.y*Math.sin(p0/530*Math.PI);
  g.save();g.globalAlpha=alpha*(1-p0/530)*.52;g.translate(px,py);g.rotate(d.phase+p0*.018);g.fillStyle=i%5===0?p.rim:'#626776';
  g.beginPath();g.ellipse(0,0,d.s*.49,d.s*.25,.22,0,TAU);g.fill();g.restore();
 }
 g.restore();
}
function collision(t){
 const u=(t-3710)/1000,release=(t-3990)/1000;if(u<0||u>1.2)return;
 const x=558,y=237,a=fade(0,.036,.29,.49,u);
 if(a){
  // A compressed, bowed impact plane briefly resists the charge.
  g.save();g.globalAlpha=a*.88;g.shadowColor='#ffac41';g.shadowBlur=18;g.lineCap='round';
  g.strokeStyle='#fff3b9';g.lineWidth=7.2;g.beginPath();g.moveTo(x+9,y-117);g.bezierCurveTo(x-22,y-57,x-30,y+40,x+8,y+117);g.stroke();
  g.shadowBlur=0;g.globalAlpha=a*.26;g.strokeStyle='#f3a636';g.lineWidth=15;g.beginPath();g.moveTo(x+9,y-141);g.bezierCurveTo(x-38,y-67,x-42,y+51,x+8,y+141);g.stroke();
  g.globalAlpha=a*.87;g.strokeStyle='#ffcf63';g.lineWidth=2.1;
  for(let j=0;j<7;j++){let r=-1.48+j*.49;g.beginPath();g.moveTo(x-14,y);g.lineTo(x+Math.cos(r)*28,y+Math.sin(r)*43);g.lineTo(x+Math.cos(r+.17)*58,y+Math.sin(r+.08)*82);g.stroke()}
  g.restore();
 }
 const r=fade(0,.075,.22,.78,release);
 if(r){let p=smooth(0,.78,release);g.globalAlpha=r*.7;bloom(x+20,y,100+245*p,[[0,'#fffbe4'],[.10,'#fff59fcc'],[.35,'#ffb52e6a'],[.67,'#e83f2130'],[1,'#e8421c00']]);g.globalAlpha=r*.84;arc(x+35+125*p,y,10+38*p,49+158*p,0,TAU,'#ffe9a4',5.7);g.globalAlpha=r*.43;arc(x+24+125*p,y,14+48*p,62+166*p,0,TAU,'#ffb339',11);g.globalAlpha=1}
 const a2=fade(0,.08,.21,.88,release);
 if(a2>0){g.save();g.globalAlpha=a2;
  for(let i=0;i<sparks.length;i++){let z=sparks[i],dt=Math.max(0,release),vx=Math.cos(z.a)*z.v,vy=Math.sin(z.a)*z.v*.65,px=x+vx*dt+dt*130,py=y+vy*dt+30*dt*dt;line(px,py,px-vx*.045-z.l*.4,py-vy*.045,i%7===0?'#f3422c':i%3===0?'#fffbe8':'#fbc557',z.r);}
  g.restore()}
 const flash=fade(0,.045,.085,.31,release);
 if(flash>0){g.globalAlpha=flash*.81;bloom(x+36,y,510,[[0,'#fffef0'],[.2,'#fff0a8af'],[.55,'#ffc3594a'],[1,'#feba3900']]);g.globalAlpha=1}
}
function finish(t){
 const a=smooth(TA-200,TA+600,t);
 if(!a)return;
 g.save();g.translate(400,250);g.globalAlpha=a*.29;
 arc(0,0,180,158,.16,Math.PI-.16,'#c5ad75',1.4);
 arc(0,0,180,158,Math.PI+.16,TAU-.16,'#c5ad75',1.4);
 for(let side of [-1,1]){g.save();g.scale(side,1);
  poly([[108,-35],[233,-77],[195,-16],[131,4]],'#b3996435','#c5ac77',.6);
  poly([[129,8],[195,-11],[185,24],[143,31]],'#b3996435');
  poly([[139,30],[185,25],[158,49]],'#b3996435');g.restore()}
 g.restore()
}
function render(ms){
 const t=clamp(ms/D)*D;g.setTransform(2,0,0,2,0,0);g.globalAlpha=1;
 let trauma=0;
 for(const v of swords){let dt=(t-v.at)/1000;if(dt>=0&&dt<.32)trauma+=Math.exp(-dt*14)*5.5}
 let h=(t-3710)/1000;if(h>=0&&h<.28)trauma+=2.5*Math.exp(-h*10);
 let r=(t-3990)/1000;if(r>=0&&r<.47)trauma+=9*Math.exp(-r*8);
 background(t);g.save();g.translate(Math.sin(t*.103)*trauma,Math.sin(t*.087+1)*trauma*.66);fallingSwords(t);drawCharge(t);collision(t);g.restore();finish(t);
 quote.style.opacity=fade(100,430,2680,2920,t).toFixed(3);q2.style.opacity=smooth(1250,1590,t).toFixed(3);
 title.style.opacity=smooth(TA,TA+410,t).toFixed(3);title.style.transform='translateY(-50%) scale('+lerp(.93,1,smooth(TA,TA+520,t))+')';
 seek.value=String(t);time.textContent=(t/1000).toFixed(1)+' / 7.6초';
}
let pos=0,playing=false,origin=0,raf=0,prior=-999;
function stop(){playing=false;cancelAnimationFrame(raf);btn.textContent='연출 재생'}
function tick(now){if(!playing)return;pos=Math.min(D,now-origin);if(now-prior>32||pos===D){render(pos);prior=now}if(pos<D&&root.isConnected)raf=requestAnimationFrame(tick);else stop()}
function start(reset=false){if(reset||pos===D)pos=0;cancelAnimationFrame(raf);playing=true;origin=performance.now()-pos;prior=-999;btn.textContent='일시정지';raf=requestAnimationFrame(tick)}
btn.addEventListener('click',()=>playing?stop():start());again.addEventListener('click',()=>start(true));seek.addEventListener('input',()=>{stop();pos=Number(seek.value);render(pos)});
render(1650);seek.value='0';time.textContent='0.0 / 7.6초';
return {render, dispose(){stop();}};
})();

  }}
});
function hasApprovedAwakening(p){return Object.prototype.hasOwnProperty.call(awApprovedScenes,p.key);}
function attachApprovedAwakening(host,p){
 const spec=awApprovedScenes[p.key], panel=host.querySelector('.aw-approved-mount');
 if(!spec||!panel)return null;
 const shadow=panel.attachShadow({mode:'open'});
 shadow.innerHTML='<style>:host{display:block;color:#fff;font-family:-apple-system-body,ui-sans-serif,-apple-system,system-ui,"Segoe UI",Helvetica,"Apple Color Emoji",Arial,sans-serif,"Segoe UI Emoji","Segoe UI Symbol";font-size:16px;line-height:26px;font-weight:400;letter-spacing:normal;-webkit-font-smoothing:antialiased}*{box-sizing:border-box} :host > div{width:100%} #'+spec.rootId+' > :not(:first-child){display:none!important}'+spec.css+'</style>'+spec.html;
 const effect=spec.mount(shadow);
 effect.render(0);
 return {render:ms=>effect.render(ms),dispose(){effect.dispose();shadow.replaceChildren();}};
}
// COUNTER:EFFECT — Awakening cinematic engine v7
// All scene geometry is original vector artwork, with a fixed 640 x 400 stage.
// Game logic calls queueAwakeningPresentation(characterId) as before.
const awakeningScenes = [
 {id:37,key:'siegfried',name:'힐데',form:'타입 : 지크프리트',en:'TYPE : SIEGFRIED',accent:'#efce84',bg:'#252015',duration:6500,titleAt:4130,quotes:[['클리포트 인자,',0,1280],['개방!',2380,820]]},
 {id:121,key:'ace-of-wings',name:'이수연',form:'에이스 오브 윙즈',en:'ACE OF WINGS',accent:'#62b8ff',bg:'#142f50',duration:6400,titleAt:4230,quotes:[['재난은 언제나\n하늘에서 내려오는 법이지.',0,2210],['조심하라고.',2210,910]]},
 {id:124,key:'arhat',name:'주시윤',form:'아라한',en:'ARHAT',accent:'#ed344e',bg:'#19090d',duration:5800,titleAt:3550,quotes:[]},
 {id:128,key:'singularity',name:'신지아',form:'싱귤러리티',en:'SINGULARITY',accent:'#d7caff',bg:'#1b182a',duration:6500,titleAt:4260,quotes:[['모두를 위해 쓰겠어요.',0,1800],['이 날개를.',1880,1500]],titleY:70.5},
 {id:131,key:'sigma',name:'시그마',form:'파이널 페이즈',en:'FINAL PHASE',accent:'#a2ff63',bg:'#132a1a',duration:6000,titleAt:3900,quotes:[['최강 파워 모드!',0,2050,'sigma-start'],['인스톨 완료!',2920,900,'sigma-done']],titleY:73},
 {id:136,key:'kresnik',name:'류드밀라',form:'크레스니크',en:'K R E S N I K',accent:'#e275a5',bg:'#293a48',duration:7800,titleAt:5810,quotes:[],snapAt:5390},
 {id:129,key:'gargantua',name:'마리아 안토노프',form:'가르강튀아',en:'GARGANTUA',accent:'#59c9ff',bg:'#112849',duration:6500,titleAt:4130,quotes:[['현장은 지금부터 내게 맡기도록.',0,3300]]},
 {id:127,key:'storm-bringer',name:'제이크 워커',form:'스톰 브링거',en:'STORM BRINGER',accent:'#58adff',bg:'#0c2448',duration:6800,titleAt:3530,quotes:[['어이, 많이 기다렸나?',0,3250]]},
 {id:94,key:'six-wings',name:'나유빈',form:'육익',en:'SIX WINGS',accent:'#fb6845',bg:'#350e08',duration:6500,titleAt:3650,quotes:[['시끄럽군요.\n조용하게 만들어 드리죠.',0,2950]]},
 {id:93,key:'altergressive',name:'서윤',form:'얼터그레시브',en:'ALTERGRESSIVE',accent:'#cf8aff',bg:'#251039',duration:6200,titleAt:3950,quotes:[['얼터그레시브 모드,',0,1600],['활성화.',1660,1350]]},
 {key:'minerva',name:'카린 웡',form:'미네르바',en:'MINERVA',aliases:['카린 윙'],accent:'#5cbcff',bg:'#14283a',duration:6300,titleAt:3900,quotes:[['전술 무장 시스템 전개.\n아이기스 온라인!',0,2600]]},
 {key:'cold-case',name:'호라이즌',form:'콜드 케이스',en:'COLD CASE',accent:'#72d8ff',bg:'#132637',duration:7000,titleAt:3800,quotes:[['기동 목적은, 인류 수호.',0,2440]]},
 {key:'braidwood',name:'앨리스 브레이드우드',form:'',en:'ALICE BRAIDWOOD',aliases:['엘리스 브레이드우드'],accent:'#ff8544',bg:'#35160b',duration:6700,titleAt:4100,quotes:[['이머전시 콜, 앨리스 출격하겠다!',0,2460]]},
 {key:'yeonhwa',name:'연화',form:'',en:'YEONHWA',accent:'#dce0e6',bg:'#36383c',duration:6380,titleAt:4290,quotes:[['제 8식 전개, 적을 섬멸할게요.',0,2230]]},
 {key:'fenrir',name:'유미나',form:'타입:펜릴',en:'TYPE: FENRIR',accent:'#ffc448',bg:'#211707',duration:7600,titleAt:4110,quotes:[['전력으로 맞서겠어!',0,2350]]},
 {key:'first-wing',name:'에이미',form:'퍼스트윙',en:'FIRST WING',accent:'#ff638a',bg:'#311121',duration:6600,titleAt:4130,quotes:[['자, 뭐가 낚였나 봐야지?',0,2780]]},
 {key:'solar-codex',name:'유나 스프링필드',form:'솔라 코덱스',en:'SOLAR CODEX',accent:'#ffae4b',bg:'#341909',duration:7000,titleAt:4800,quotes:[['날아라, 레일리!',0,2450],['소환 완료!',2780,1670,'railey']],titleY:69},
 {key:'chancellor',name:'레지나 맥크레디',form:'종신 학회장',en:'REGINA MACCREADY',accent:'#b9edff',bg:'#183b50',duration:9600,titleAt:6730,quotes:[['우리는 무지한 자들의 이정표가 되리니.',0,2450]]},
 {key:'chifuyu',name:'나나하라 치후유',form:'역신베기',en:'NANAHARA CHIFUYU',aliases:['나나하라 치우휴'],accent:'#f05b69',bg:'#2d0e15',duration:7500,titleAt:4770,quotes:[['네 운명이 가진 모든 것을 보여봐라.',0,2340]],titleY:69},
 {id:96,key:'lee-jisoo',name:'이지수',form:'',en:'LEE JISOO',accent:'#ff493e',bg:'#16070b',duration:7600,titleAt:5260,quotes:[['이 저주는...',120,1250],['내 대에서 끊겠어.',1370,1400]]},
 {key:'curian',name:'큐리안',form:'',en:'CURIAN',accent:'#ffcf64',bg:'#080d19',duration:7600,titleAt:5350,quotes:[['가자, 허밋,',100,1150],['우리가 안식에 들 땅을 지키기 위해.',1250,1670]]}
];

const awakeningNorm = value => String(value || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
function getAwakeningPresentation(characterId) {
 const definition = characterCatalog.find(c => Number(c.id) === Number(characterId));
 if (!definition || String(definition.rarity).toUpperCase() !== 'UR') return null;
 const name=awakeningNorm(definition.name);
 const matches=p=>[p.name,...(p.aliases||[])].some(n=>name.includes(awakeningNorm(n)));
 // IDs remain useful for the roster version supplied, but never select a different character.
 return awakeningScenes.find(p=>Number(p.id)===Number(characterId)&&matches(p)) || awakeningScenes.find(matches) || null;
}
const awEsc = s => String(s).replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const awN = n => Number(n.toFixed(2));
function awRandom(seed) { return () => ((seed=Math.imul(1664525,seed)+1013904223|0)>>>0)/4294967296; }
let awakeningInstance = 0;

function buildAwakeningScene(p, id, reduced=false) {
 if(hasApprovedAwakening(p))return '<div class="aw-approved-stage" data-scene="'+awEsc(p.key)+'"><div class="aw-approved-mount"></div></div>';
 const url=n=>'url(#'+id+'-'+n+')';
 const grad=n=>id+'-'+n;
 const accent=p.accent;
 const rng=awRandom(531+Array.from(p.key).reduce((n,c)=>n+c.charCodeAt(0),0));
 const rnd=(a,b)=>a+(b-a)*rng();
 const seq=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join('');
 const A=(kind,t,d,body,vars='')=>`<g class="aw-anim aw-${kind}" style="--at:${t}ms;--len:${d}ms;${vars}">${body}</g>`;
 const G=(x,y,body,extra='')=>`<g transform="translate(${x} ${y}) ${extra}">${body}</g>`;
 const path=(d,c=accent,w=1,ex='')=>`<path d="${d}" pathLength="1" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${ex}/>`;
 const circle=(r,c=accent,w=1,ex='')=>`<circle r="${r}" fill="none" stroke="${c}" stroke-width="${w}" ${ex}/>`;
 const P=(d,c=accent,stroke='none',w=1,ex='')=>`<path d="${d}" fill="${c}" stroke="${stroke}" stroke-width="${w}" stroke-linejoin="round" ${ex}/>`;
 const diamond=(r,c=accent,fill='none')=>P(`M0 -${r} ${awN(r*.62)} 0 0 ${r} -${awN(r*.62)} 0Z`,fill,c,1.6);
 const white='#f8fcff';
 const glow=(d,c,w)=>path(d,c,w*2.6,'opacity=".14"')+path(d,c,w,'opacity=".87"')+path(d,white,Math.max(.8,w*.24));
 const cut=(d,t,dur,c=accent,w=6)=>A('cut',t,dur,glow(d,c,w));
 const flash=(t,d=380,color=white,op=.8)=>A('flash',t,d,`<rect x="-640" y="-400" width="1920" height="1200" fill="${color}" opacity="${op}"/>`);
 const bloom=(x,y,r,t,d=650,kind='bloom')=>G(x,y,A(kind,t,d,`<circle r="${r}" fill="${url('light')}"/>`));
 const shock=(x,y,r,t,d=820,color=accent)=>{
   const rays=seq(12,i=>`<g transform="rotate(${i*30+awN(rnd(-8,8))})">${path('M0 -'+(r*.65)+'V-'+(r*.96),color,1,'opacity=".7"')}</g>`);
   return G(x,y,A('shock',t,d,circle(r,color,2)+circle(r*.73,white,1,'opacity=".75"')+rays));
 };
 const star=(x,y,r,t,d,color=white)=>G(x,y,A('star',t,d,P(`M0 -${r} ${r*.13} -${r*.13} ${r} 0 ${r*.13} ${r*.13} 0 ${r} -${r*.13} ${r*.13} -${r} 0 -${r*.13} -${r*.13}Z`,color)+circle(r*.48,accent,.8,'opacity=".55"')));
 const ring=(r,color=accent)=>circle(r,color,1.2,'stroke-dasharray="28 8 2 8"')+circle(r-9,color,.7,'opacity=".6"')+circle(r+7,color,.7,'stroke-dasharray="2 9"');
 const grid=(color=accent)=>`<g stroke="${color}" opacity=".10" stroke-width=".6">${seq(25,i=>`<path d="M${i*28} 0V400"/>`)}${seq(17,i=>`<path d="M0 ${i*25}H640"/>`)}</g>`;
 const shards=(t,color=white,count=12,cx=320,cy=200)=>{
   const crack=seq(9,i=>{const a=(i/9)*Math.PI*2+rnd(-.2,.2),r1=rnd(55,94),r2=rnd(145,190),r3=rnd(330,430);
     return path(`M${cx} ${cy}L${awN(cx+Math.cos(a)*r1)} ${awN(cy+Math.sin(a)*r1)}L${awN(cx+Math.cos(a+.2)*r2)} ${awN(cy+Math.sin(a+.2)*r2)}L${awN(cx+Math.cos(a-.07)*r3)} ${awN(cy+Math.sin(a-.07)*r3)}`,color,1.25);
   });
   const chips=seq(count,i=>{const a=i/count*Math.PI*2,rad=rnd(32,132),x=cx+Math.cos(a)*rad,y=cy+Math.sin(a)*rad;
     return G(awN(x),awN(y),A('fragment',t+230+(i%4)*22,650+i%3*120,P(`M0 0 ${awN(rnd(12,42))} ${awN(rnd(-40,-8))} ${awN(rnd(-40,-15))} ${awN(rnd(-25,35))}Z`,color,color,.6,'fill-opacity=".20"'),`--dx:${awN(Math.cos(a)*rnd(110,230))}px;--dy:${awN(Math.sin(a)*rnd(80,160))}px;--rot:${awN(rnd(-140,140))}deg;`));
   });
   return A('cut',t,600,crack)+chips;
 };
 const sparks=(count,t,d,col=accent,mode='up')=>seq(count,i=>{
   const x=rnd(5,635),y=mode==='up'?rnd(205,410):rnd(15,390),dx=mode==='up'?rnd(-80,80):rnd(-200,200),dy=mode==='up'?rnd(-190,-70):rnd(-100,100);
   return G(awN(x),awN(y),A('spark',t+rnd(0,500),d+rnd(-200,300),P(`M0 0 ${awN(rnd(1,3))} -${awN(rnd(3,8))} 4 1Z`,i%5===0?white:col),`--dx:${awN(dx)}px;--dy:${awN(dy)}px;`));
 });
 const mechRing=(r,segments=10,c=accent)=>circle(r,c,1.5)+circle(r-11,c,.8,'opacity=".45"')+seq(segments,i=>`<g transform="rotate(${i*360/segments})">${P(`M-18 -${r+18}H18L24 -${r+6} 17 -${r-9}H-17L-24 -${r+6}Z`,'#20344d',c,.9)}${path(`M-12 -${r+7}H12M0 -${r+15}V-${r-7}`,white,1.3)}</g>`);
 let back='',front='',overlay='',extra='',customDefs='';
 switch(p.key) {
  case 'siegfried': {
   const blade=P('M0 -103 9 -79 7 72 20 80 19 87 5 88 4 111 -4 111 -5 88 -19 87 -20 80 -7 72 -9 -79Z',url('gold'),'#f6dba1',1.2)+path('M0 -97V74','#fff4c8',1.2);
   const loop=(a)=>`<g transform="rotate(${a})"><ellipse rx="28" ry="91" fill="none" stroke="#b98e42" stroke-width="9" opacity=".22"/><ellipse rx="28" ry="91" fill="none" stroke="#f3d9a1" stroke-width="2.8"/><ellipse rx="22" ry="84" fill="none" stroke="#d6af69" stroke-width="1" stroke-dasharray="4 5"/></g>`;
   const mark=G(320,200,A('appear',3210,280,diamond(47,'#ffe7a0',url('gold'))+diamond(34,'#fff2bc','none')));
   const symbols=G(113,205,A('pop',1180,620,loop(-32)))+G(527,205,A('pop',1180,620,loop(32)))+
     G(208,184,A('slide-down',1830,500,blade),'rotate(-8)')+G(432,184,A('slide-down',1930,480,blade),'rotate(8)')+mark;
   front+=A('exit',3710,300,symbols)+bloom(320,200,160,3480,600)+flash(3610,520,'#fff3cb',.70);
   back+=G(320,200,A('appear',4130,450,circle(153,'#c69a4a',.8,'opacity=".28"')+circle(161,'#eac678',.7,'stroke-dasharray="2 12" opacity=".24"')));
   break;
  }
  case 'ace-of-wings': {
   const bursts=[[560,172,57,3320],[466,88,42,3410],[430,301,50,3490],[291,135,60,3560],[167,273,55,3670],[95,92,42,3770],[590,59,33,3840],[320,200,147,4010]];
   front+=cut('M675 200H-35',3100,1000,'#54b4ff',9);
   bursts.forEach(([x,y,r,t])=>{front+=bloom(x,y,r,t,850)+shock(x,y,r,t,900,'#9ad7ff');});
   front+=flash(4010,520,'#dff5ff',.52);
   back+=G(320,200,A('appear',4230,700,path('M-268 0H268','#4b9eff',.8,'opacity=".42"')));
   break;
  }
  case 'arhat': {
   // The dialogue is literally divided into two pieces along the initial cut.
   extra+=`<div class="aw-arhat-world aw-world-left"></div><div class="aw-arhat-world aw-world-right"></div><div class="aw-arhat-half aw-left">너무 늦진 않았죠?</div><div class="aw-arhat-half aw-right">너무 늦진 않았죠?</div>`;
   front+=cut('M443 -24L195 433',1900,650,'#f21f42',12)+A('hold',2230,810,path('M443 -24L195 433','#ffffff',2.4));
   const fractures=['M401 56L327 72 275 61 120 110','M378 101L445 129 476 120 655 182','M356 145L280 128 248 168 -10 151','M329 201L414 227 452 217 648 285','M292 259L212 233 160 260 -20 265','M261 314L339 346 396 339 553 410'];
   front+=fractures.map((d,i)=>A('cut',2220+i*105,670,path(d,'#f8f8f8',1.7))).join('');
   front+=shards(2940,'#d7d7d7',15)+flash(3250,430,'#f4f4f4',.55);
   back+=A('appear',3520,650,P('M0 0H640V400H0Z','#070707'));
   break;
  }
  case 'singularity': {
   // Five angular light-blades per side. Each tip has an independent silhouette:
   // the long diagonal pair, broad middle blades and the two tapered lower blades.
   const contours=[
     'M310 180L59 36L142 127L195 158L219 179L285 188Z',
     'M308 185L22 113L110 188L161 214L269 207Z',
     'M309 191L60 217L168 255L238 235L285 207Z',
     'M310 199L125 298L221 284L272 250Z',
     'M312 205L217 323L265 277L299 234Z'
   ];
   const ridges=['M59 36L142 127L309 180','M22 113L161 214L308 185','M60 217L168 255L309 191','M125 298L272 250L310 199','M217 323L299 234L312 205'];
   customDefs+=`<linearGradient id="${grad('jia-feather')}" gradientUnits="userSpaceOnUse" x1="64" y1="105" x2="313" y2="184"><stop stop-color="#f4f3ff"/><stop offset=".42" stop-color="#dad2ef"/><stop offset=".78" stop-color="#b9a5e1" stop-opacity=".86"/><stop offset="1" stop-color="#8870be" stop-opacity=".20"/></linearGradient><filter id="${grad('jia-glow')}" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="2.7"/></filter>`;
   const feathers=contours.map((d,i)=>{
     const t=1880+i*110;
     const blade=P(d,url('jia-feather'),'#ddd4f7',.7,'fill-opacity=".87" stroke-opacity=".48"');
     const light=P(d,'#d9caff','none',1,'opacity=".34"');
     return A('wings-left',t,850,`<g filter="${url('jia-glow')}">${light}</g>`+blade+path(ridges[i],'#f1eaff',.7,'opacity=".24"'));
   }).join('');
   const dust=seq(28,i=>`<circle cx="${awN(rnd(9,631))}" cy="${awN(rnd(6,390))}" r="${awN(rnd(.7,2.1))}" fill="#e9e3fa" opacity="${awN(rnd(.18,.45))}"/>`);
   back+=A('appear',580,700,dust);
   back+=G(320,158,A('appear',1220,950,circle(119,'#b8a9df',1.1,'opacity=".31"')+circle(129,'#b2a2da',1.5,'stroke-dasharray="2 9" opacity=".28"')));
   back+=feathers+`<g transform="translate(640 0) scale(-1 1)">${feathers}</g>`;
   const core=path('M0 -72V72 M-51 0H51','#e9e1fe',1.25,'opacity=".80"')+P('M0 -34L15 0L0 34L-15 0Z','#e6dfff','#f7f2ff',1.2)+P('M0 -19L8 0L0 19L-8 0Z','#c4a4ed','#f4eaff',.8)+path('M0 -19V19M-8 0H8','#fff8ff',.75,'opacity=".70"');
   back+=G(320,158,A('pop',2830,600,`<g filter="${url('jia-glow')}">${core}</g>`+core));
   front+=bloom(320,158,155,3370,720)+shock(320,158,174,3460,900,'#e5dcff')+flash(3810,550,'#eae3ff',.48);
   break;
  }
  case 'sigma': {
   // Layered installation display, staged attachment of the mechanical panels,
   // and a restrained green energy pulse at the core's final lock.
   const green='#aaff71',light='#e6ffbc',dark='#12291f';
   customDefs+=`<linearGradient id="${grad('sigma-armor')}" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#334e40"/><stop offset=".48" stop-color="#172e26"/><stop offset="1" stop-color="#0a1511"/></linearGradient>`;
   back+=grid('#88e488');
   back+=A('appear',120,400,path('M22 42V22H110M530 22H618V42M22 358V378H110M530 378H618V358','#a0e599',1.5)+path('M30 47V32H80M560 32H610V47M30 353V368H80M560 368H610V353','#8bd98b',.65,'opacity=".5"'));
   const readout=`<g fill="#a8e6a0" font-family="monospace" font-size="8" letter-spacing="1.4" opacity=".7"><text x="34" y="58">POWER MODE</text><text x="606" y="58" text-anchor="end">SYSTEM ONLINE</text></g>`;
   back+=A('appear',220,430,readout);
   const segments=seq(18,i=>A('appear',330+i*83,115, P(`M${154+i*18.4} 240h14.4v9h-14.4Z`,i%4===0?light:green)));
   const bar=P('M142 232H498V257H142Z','#101e15','#6bbf67',.9)+P('M149 236H491V253H149Z','none','#547b50',.6)+segments;
   back+=A('exit',2070,210,A('appear',240,230,bar));
   const outer=ring(108,green)+circle(118,'#4b9a60',.8,'stroke-dasharray="5 8"')+circle(88,'#66d999',1.3,'stroke-dasharray="43 12"')+seq(36,i=>`<g transform="rotate(${i*10})">${path('M0 -116V-'+(i%3===0?'104':'111'),i%3===0?light:'#4b9655',i%3===0?1.25:.55)}</g>`);
   back+=G(320,147,A('spin-in',1550,750,outer));
   const armor=P('M-36 -52L-91 -88 -147 -71 -167 -31 -140 26 -82 47 -36 15 -24 -15Z',url('sigma-armor'),'#9be99a',1.4)
     +P('M-89 -88L-117 -117 -165 -91 -147 -71 -110 -80Z','#294736','#8ac48c',1)
     +P('M-140 26L-155 73 -109 58 -82 47Z','#193e2f','#78c78c',1)
     +P('M-140 -55L-84 -38 -53 -12 -83 12 -138 -6 -153 -30Z','#244b2e','#a3ee85',.9)
     +P('M-132 -44L-91 -31 -67 -12 -90 4 -132 -10 -143 -30Z','#91f660','#d7ffc8',.7,'fill-opacity=".82"')
     +P('M-153 -30L-144 -16 -139 9 -117 21 -130 29 -151 8 -162 -28Z','#12271e','#50865b',.8)
     +path('M-116 -82L-98 -62 -70 -54M-144 48L-130 38 -107 42M-84 23L-60 6M-151 -63L-159 -48',light,1.2,'opacity=".68"')
     +seq(4,i=>P(`M${-124+i*8} -17h4v9h-4Z`,'#1c4b27','none',1,'opacity=".68"'));
   const module=P('M-64 -72L-94 -106 -130 -104 -149 -87 -122 -69 -96 -75 -76 -57Z',url('sigma-armor'),'#6bc878',1)
     +P('M-132 -91L-119 -101 -99 -101 -88 -89 -96 -81 -117 -82Z','#96fc6d','#d6ffc7',.7)
     +path('M-142 -87L-128 -73 -109 -72',green,1.5);
   const pod=P('M-63 31L-92 68 -126 76 -141 58 -120 42 -95 45 -76 23Z',url('sigma-armor'),'#81d389',1)
     +P('M-128 57L-118 50 -102 52 -94 64 -122 69Z','#8ae46b','#bfffa2',.7);
   const assembly=A('from-left',1990,555,armor)+A('slide-down',2220,470,module)+A('pop',2350,440,pod);
   back+=G(320,147,assembly)+G(320,147,`<g transform="scale(-1 1)">${assembly}</g>`);
   const hex=P('M0 -61L53 -31 53 31 0 61 -53 31 -53 -31Z','#12261b','#a4f17b',1.6)+P('M0 -52L45 -26 45 26 0 52 -45 26 -45 -26Z','#1d4028','#5f9f5d',.8);
   back+=G(320,147,A('pop',2430,460,hex+path('M32 -36H-27L14 0 -27 36H32','#75d843',14,'opacity=".32"')+path('M32 -36H-27L14 0 -27 36H32','#b4ff83',8)+path('M32 -36H-27L14 0 -27 36H32','#f0ffe8',2.2)));
   back+=G(320,147,A('appear',2810,270,path('M-56 -70V-82H-37M56 -70V-82H37M-56 70V82H-37M56 70V82H37',light,2.2)));
   front+=G(320,147,A('shock',2820,710,circle(72,light,1.8)+circle(91,green,.8)+path('M-112 0H-62M62 0H112M0 -110V-62M0 62V110',green,1.4)));
   front+=bloom(320,147,90,2910,520)+sparks(14,2830,780,green,'scatter');
   front+=flash(3760,520,'#ddffd2',.56)+G(320,147,A('shock',3810,800,circle(115,green,1.4)+circle(100,light,.9)));
   break;
  }
  case 'kresnik': {
   extra='<canvas class="aw-kresnik-image" width="1280" height="800" aria-label="적들에게 강철의 눈보라를 선사하도록!"></canvas>';
   // The actual storm and dialogue pixels are sucked into a rotating event horizon.
   front+=star(320,200,10,5130,340,'#edd5ff');
   front+=A('cross',5460,650,P('M0 195H640V205H0Z','#ef326d')+P('M0 198H640V202H0Z','#fff2f8')+P('M315 0H325V400H315Z','#925aff')+P('M319 0H321V400H319Z','#f8edff'));
   front+=bloom(320,200,120,5460,630)+flash(5520,400,'#f9d2ff',.28);
   break;
  }
  case 'gargantua': {
   const portals=[[80,60,-46],[560,60,46],[45,200,0],[595,200,0],[80,340,46],[560,340,-46]];
   back+=A('exit',3700,370,portals.map(([x,y,a],i)=>G(x,y,A('pop',1100+Math.floor(i/2)*300,400,`<ellipse rx="18" ry="44" fill="#0a1e40" stroke="#4e8cff" stroke-width="5" opacity=".8"/><ellipse rx="13" ry="40" fill="#081329" stroke="#9bd3ff" stroke-width="1.6"/><ellipse rx="23" ry="50" fill="none" stroke="#438bff" stroke-width="1" stroke-dasharray="5 4"/>`),'rotate('+a+')')).join(''));
   portals.forEach(([x,y],i)=>front+=cut(`M${x} ${y}L320 200`,2840+i*85,690,'#63dcff',19));
   front+=bloom(320,200,160,3210,800)+shock(320,200,168,3370,820)+flash(3670,470,'#d8f5ff',.64);
   back+=G(320,200,A('spin-in',3940,700,mechRing(132,10,'#61b2ff')+circle(112,'#72b7ff',1,'stroke-dasharray="14 7" opacity=".7"')));
   break;
  }
  case 'storm-bringer': {
   // Precomputed, irregularly oriented branches. No per-frame particle simulation.
   const bolt=(x,y,ex,ey,width,seed,major=false)=>{
    const r=awRandom(seed);
    const fract=(a,b,depth,cap)=>{
      if(!depth)return [a,b];
      const dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy)||1;
      const j=(r()-.5)*Math.min(cap,len*.56);
      const mid=[(a[0]+b[0])/2-dy/len*j,(a[1]+b[1])/2+dx/len*j];
      return fract(a,mid,depth-1,cap*.72).slice(0,-1).concat(fract(mid,b,depth-1,cap*.72));
    };
    const toPath=pts=>pts.map(([a,b],i)=>(i?'L':'M')+awN(a)+' '+awN(b)).join('');
    const pts=fract([x,y],[ex,ey],major?5:4,major?94:66);
    let b=glow(toPath(pts),'#3396ff',width);
    const step=major?5:4;
    for(let j=2;j<pts.length-2;j+=step){
      const [sx,sy]=pts[j],a=r()*Math.PI*2,dist=(major?75:38)+r()*(major?145:85),tx=sx+Math.cos(a)*dist,ty=sy+Math.sin(a)*dist;
      const branch=fract([sx,sy],[tx,ty],major?3:2,major?40:25);
      b+=glow(toPath(branch),'#5abaff',major?2.8:1.1);
      if(major&&j%2===0){const [bx,by]=branch[3];b+=glow(toPath(fract([bx,by],[bx+Math.cos(a+.85)*dist*.45,by+Math.sin(a+.85)*dist*.45],2,15)),'#76c8ff',1.0);}
    }
    return b;
   };
   front+=seq(24,i=>{const x=rnd(-40,680),y=rnd(-30,430),ang=rnd(0,Math.PI*2),len=rnd(80,280);return A('lightning',250+i*112+rnd(0,90),180+rnd(0,130),bolt(x,y,x+Math.cos(ang)*len,y+Math.sin(ang)*len,rnd(1.2,3.6),i+17));});
   // Main strike is visibly thicker and hits the geometrical center (320,200).
   const main=bolt(320,-28,320,200,22,891,true)+bolt(320,200,320,445,25,912,true);
   front+=A('lightning',3230,590,main)+bloom(320,200,206,3260,610)+shock(320,200,165,3340,760,'#7ccfff')+flash(3245,500,'#d7efff',.67);
   back+=seq(10,i=>{const x=rnd(-10,650),y=rnd(10,390),a=rnd(0,6.28),l=rnd(82,150);return A('lightning',3770+i*190,210,bolt(x,y,x+Math.cos(a)*l,y+Math.sin(a)*l,1.8,650+i));});
   break;
  }
  case 'six-wings': {
   // 10 original tapered geometric feathers, no heavy particle effects.
   const feather=P('M0 0 20 -6 38 -11 49 -11 62 -6 70 -6 84 -9 104 -7 135 0 104 7 84 9 70 6 62 6 49 11 38 11 20 6Z',url('redmetal'),'#f08045',1.1)+P('M10 0 38 -6.3 54 0 38 6.3Z','#130906','#ffd195',1.0)+path('M61 0H122','#ef8b52',.65);
   const fan=seq(5,i=>`<g transform="rotate(${[-68,-39,-4,34,66][i]}) scale(${[1.55,1.95,2.03,1.96,1.55][i]})">${A('pop',3370+i*45,400,feather)}</g>`);
   back+=G(320,200,fan)+G(320,200,`<g transform="scale(-1 1)">${fan}</g>`);
   front+=A('pillar',2820,750,P('M255 -20H385V420H255Z','#991b13','none',1,'opacity=".40"')+P('M290 -20H350V420H290Z','#fb4a24')+P('M310 -20H330V420H310Z','#fff0c5'));
   front+=flash(2950,420,'#ffb17c',.60)+bloom(320,200,125,3230,520);
   break;
  }
  case 'altergressive': {
   back+=grid('#933cca');
   const cross=ring(102,'#c36eff')+circle(83,'#e682cd',1.3,'stroke-dasharray="75 10"')+path('M-140 0H-105M105 0H140M0 -140V-105M0 105V140','#e89efc',2)+path('M-44 -28V-44H-28M44 -28V-44H28M44 28V44H28M-44 28V44H-28','#f5bbff',2.2)+path('M-9 0H9M0 -9V9','#fd87b6',1.2);
   back+=G(320,200,A('exit',3200,400,A('spin-in',920,650,cross)));
   front+=cut('M-20 25L660 307',2920,540,'#a549ea',17)+cut('M670 55L-20 345',3070,550,'#ec6bb5',17)+cut('M-30 285L665 122',3230,530,'#ad66ff',24)+cut('M675 200H-35',3490,660,'#c375ff',40)+flash(3730,430,'#eed0ff',.59);
   back+=G(320,200,A('appear',3910,430,path('M-90 -115H-157L-237 -33V33L-157 115H-90M90 -115H157L237 -33V33L157 115H90','#bd7df6',2)+path('M-113 -93H-145L-211 -28M113 -93H145L211 -28M-113 93H-145L-211 28M113 93H145L211 28','#e8a6ff',3.5)));
   break;
  }
  case 'minerva': case 'cold-case': case 'braidwood': case 'yeonhwa': case 'fenrir':
  case 'first-wing': case 'solar-codex': case 'chancellor': case 'chifuyu': {
   extra=`<canvas class="aw-direct-image" width="1280" height="800" aria-label="${awEsc(p.name)} 각성 효과"></canvas>`;
   break;
  }
 }
 const defs=`<defs>
 <radialGradient id="${grad('light')}"><stop stop-color="#ffffff"/><stop offset=".17" stop-color="${accent}"/><stop offset=".46" stop-color="${accent}" stop-opacity=".45"/><stop offset="1" stop-color="${accent}" stop-opacity="0"/></radialGradient>
 <linearGradient id="${grad('gold')}" x1="0" x2="1"><stop stop-color="#785c30"/><stop offset=".40" stop-color="#ffe9aa"/><stop offset=".62" stop-color="#d8b565"/><stop offset="1" stop-color="#8a672e"/></linearGradient>
 <linearGradient id="${grad('steel')}" x1="0" x2="1"><stop stop-color="#203243"/><stop offset=".45" stop-color="#718494"/><stop offset=".72" stop-color="#394e5e"/><stop offset="1" stop-color="#131e27"/></linearGradient>
 <linearGradient id="${grad('wing')}" x1="1" x2="0"><stop stop-color="#ffffff"/><stop offset=".48" stop-color="#e0d4ff"/><stop offset="1" stop-color="#a28ce6" stop-opacity=".35"/></linearGradient>
 <linearGradient id="${grad('redmetal')}"><stop stop-color="#682412"/><stop offset=".33" stop-color="#3c180a"/><stop offset=".7" stop-color="#522713"/><stop offset="1" stop-color="#170b08"/></linearGradient>
 <radialGradient id="${grad('violet')}"><stop stop-color="#040209"/><stop offset=".38" stop-color="#11091d"/><stop offset=".7" stop-color="#a02e5b" stop-opacity=".5"/><stop offset="1" stop-color="#8d3cd7" stop-opacity="0"/></radialGradient>
 <radialGradient id="${grad('sun')}"><stop stop-color="#ffe9af"/><stop offset=".72" stop-color="#ffc162"/><stop offset="1" stop-color="#f27822"/></radialGradient>
 <linearGradient id="${grad('sunwing')}" x1="1" x2="0"><stop stop-color="#fff3be"/><stop offset=".5" stop-color="#ffc479"/><stop offset="1" stop-color="#ed762c"/></linearGradient>
 <radialGradient id="${grad('moon')}" cx=".32" cy=".25" r=".85"><stop stop-color="#fbfdff"/><stop offset=".62" stop-color="#e1e4eb"/><stop offset="1" stop-color="#9fa7b4"/></radialGradient>
 ${customDefs}</defs>`;
 const quote=(awDirectKeys.has(p.key)?[]:p.quotes).map(([text,t,d,cls=''])=>`<div class="aw-quote ${cls}" style="--at:${t}ms;--len:${d}ms">${cls==='railey'?'<small>레일리</small>':''}${awEsc(text).replace(/\n/g,'<br>')}</div>`).join('');
 const title=`<section class="aw-title" style="--at:${p.titleAt}ms;--title-y:${p.titleY||50}%" aria-label="${awEsc(p.name+' '+p.form)}"><div class="aw-rarity">ULTIMATE RARE</div><h2>${awEsc(p.name)}</h2><div class="aw-rule" aria-hidden="true"></div>${p.form?`<p class="aw-form">${awEsc(p.form)}</p>`:''}<div class="aw-english">${awEsc(p.en)}</div></section>`;
 // The canvas is shared by the preview and the real game. A fixed logical aspect ratio prevents shape/position drift.
 return `<div class="aw-stage aw-scene-${p.key}${reduced?' aw-reduced':''}" style="--accent:${accent};--scene-bg:${p.bg}" aria-label="${awEsc(p.name)} 각성 연출"><div class="aw-world">
 <svg class="aw-plane aw-back" viewBox="0 0 640 400" aria-hidden="true">${defs}${back}</svg>
 ${quote}${extra}
 <svg class="aw-plane aw-front" viewBox="0 0 640 400" aria-hidden="true">${defs.replaceAll(id+'-',id+'-front-')}${front.replaceAll(id+'-',id+'-front-')}</svg>
 ${title}${overlay}
 </div></div>`;
}

// Kresnik: the visible storm and Korean dialogue are one live image texture.
// The same inverse polar warp is used by the actual game and the scrub-able preview.
function attachKresnikAbsorption(host) {
 const output=host.querySelector('.aw-kresnik-image');
 if(!output || typeof output.getContext!=='function')return null;
 const W=640,H=400,D=2,CX=W/2,CY=H/2;
 const source=document.createElement('canvas');source.width=W*D;source.height=H*D;
 const ink=source.getContext('2d');if(!ink)return null;ink.setTransform(D,0,0,D,0,0);
 const random=awRandom(36156);
 const flakes=Array.from({length:106},(_,i)=>({x:random()*820,y:random()*530,l:8+random()*41,s:120+random()*210,w:.6+random()*1.65,a:.22+random()*.61,white:i%4===0}));
 const bg=ink.createRadialGradient(CX,CY,10,CX,CY,355);
 bg.addColorStop(0,'#293e50');bg.addColorStop(.55,'#14232f');bg.addColorStop(1,'#06080d');
 const vertex=`attribute vec2 a;varying vec2 uv;
 void main(){uv=a*.5+.5;gl_Position=vec4(a,0.,1.);}`;
 const fragment=`precision highp float;
 varying vec2 uv;uniform sampler2D image;uniform float progress,time;
 const vec2 size=vec2(640.,400.);const float PI=3.14159265;
 void main(){
   vec2 p=(uv-.5)*size;
   float r=length(p), a=atan(p.y,p.x);
   float q=clamp(progress,0.,1.);
   float pull=q*q*(3.-2.*q);
   float scale=mix(1.,.025,pow(q,1.17));
   float reach=380.;
   float sr=reach*pow(max(r/(reach*scale),.00001),1./(1.+.64*pull));
   float twist=-(2.1*q+4.0*pull)*(1.-smoothstep(0.,reach*1.05,sr));
   float ang=a+twist;
   vec2 coord=vec2(cos(ang),sin(ang))*sr/size+.5;
   float edge=min(min(coord.x,1.-coord.x),min(coord.y,1.-coord.y));
   vec3 dark=vec3(.014,.009,.025);
   vec3 sampled=texture2D(image,clamp(coord,0.,1.)).rgb;
   vec3 col=mix(dark,sampled,smoothstep(-.015,.047,edge));
   float onset=smoothstep(0.,.16,q);
   float fall=1.-smoothstep(.83,1.,q);
   float core=(8.+39.*smoothstep(0.,.47,q))*fall;
   float envelope=onset*fall;
   float horizon=exp(-pow((r-core)/max(2.,core*.10),2.))*envelope;
   float outer=exp(-pow((r-core)/max(7.,core*.45),2.))*envelope*.26;
   float armAngle=3.*(a-time*2.8)+4.6*log(max(r,2.)/max(core,1.));
   float arm=pow(max(0.,.5+.5*cos(armAngle)),8.);
   float stream=arm*envelope*smoothstep(core,core+12.,r)
                 *exp(-r/max(16.,155.*scale))*.63;
   vec3 violet=vec3(.51,.17,1.),red=vec3(1.,.12,.31);
   vec3 hue=mix(violet,red,.5+.5*sin(a-time*2.8));
   col=mix(col,dark,smoothstep(.88,.99,q));
   col+=hue*(horizon*.94+outer+stream);
   col=mix(col,vec3(.002,.001,.006),envelope*(1.-smoothstep(core-.8,core+1.8,r)));
   col*=1.-smoothstep(.965,1.,q);
   gl_FragColor=vec4(col,1.);
 }`;
 let gl=null,program=null,buffer=null,tex=null,shaders=[],uniforms=null;
 let target=output,ctx=null,disposed=false;
 function cleanGL(){
  if(!gl)return;
  if(tex)gl.deleteTexture(tex);if(buffer)gl.deleteBuffer(buffer);
  if(program)gl.deleteProgram(program);for(const s of shaders)gl.deleteShader(s);
  shaders=[];tex=buffer=program=null;
 }
 function useFallback(){
  cleanGL();gl=null;
  // A canvas that has acquired WebGL cannot subsequently acquire a 2D context.
  // Replace only the visual canvas, leaving the animation/title tree untouched.
  target=output.cloneNode(false);output.replaceWith(target);ctx=target.getContext('2d');if(ctx)ctx.setTransform(D,0,0,D,0,0);
 }
 try{
  gl=output.getContext('webgl',{alpha:false,antialias:false,depth:false,stencil:false,preserveDrawingBuffer:true,powerPreference:'low-power'});
  if(!gl)throw Error('WebGL unavailable');
  const compile=(kind,code)=>{const s=gl.createShader(kind);shaders.push(s);gl.shaderSource(s,code);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s;};
  program=gl.createProgram();gl.attachShader(program,compile(gl.VERTEX_SHADER,vertex));gl.attachShader(program,compile(gl.FRAGMENT_SHADER,fragment));gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
  const a=gl.getAttribLocation(program,'a');gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,2,gl.FLOAT,false,0,0);
  tex=gl.createTexture();gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,tex);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,W*D,H*D,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
  gl.uniform1i(gl.getUniformLocation(program,'image'),0);
  uniforms={progress:gl.getUniformLocation(program,'progress'),time:gl.getUniformLocation(program,'time')};
  gl.viewport(0,0,W*D,H*D);
 }catch(err){useFallback();}
 const clamp=x=>Math.max(0,Math.min(1,x));
 const smooth=(a,b,x)=>{const u=clamp((x-a)/(b-a));return u*u*(3-2*u);};
 function paintStorm(ms){
  const sec=ms/1000;
  ink.globalAlpha=1;ink.fillStyle=bg;ink.fillRect(0,0,W,H);
  for(let j=0;j<9;j++){const y=((j*63+sec*52)%490)-45;ink.globalAlpha=.04+j%3*.017;ink.strokeStyle='#e0f3ff';ink.lineWidth=3+j%3*1.3;ink.beginPath();ink.moveTo(-80,y+88);ink.bezierCurveTo(160,y-26,430,y-49,740,y-200);ink.stroke();}
  for(const f of flakes){
   const x=((f.x-sec*f.s)%820+820)%820-90,y=((f.y+sec*f.s*.28)%530+530)%530-65;
   ink.globalAlpha=f.a;ink.strokeStyle=f.white?'#f6fbff':'#b5cad7';ink.lineWidth=f.w;ink.lineCap='round';
   ink.beginPath();ink.moveTo(x,y);ink.lineTo(x+f.l,y-f.l*.35);ink.stroke();
  }
  ink.globalAlpha=smooth(0,350,ms);ink.textAlign='center';ink.textBaseline='middle';
  ink.font='700 30px system-ui, "Malgun Gothic", "Noto Sans KR", sans-serif';
  ink.shadowColor='#c65374';ink.shadowBlur=16;ink.fillStyle='#fff0f1';
  ink.fillText('적들에게 강철의 눈보라를 선사하도록!',CX,CY,590);
  ink.shadowBlur=0;ink.globalAlpha=1;
 }
 function fallbackDraw(q,t){
  if(!ctx)return;
  ctx.globalAlpha=1;ctx.fillStyle='#06030b';ctx.fillRect(0,0,W,H);
  if(q>=1)return;
  if(q<=0){ctx.drawImage(source,0,0,W,H);return;}
  const scale=1-.975*Math.pow(q,1.17),pull=q*q*(3-2*q),reach=380;
  // Radial band fallback: the complete same texture is twisted at different radii.
  // The narrow overlap removes seams without multiplying the particle count.
  const rings=24;
  for(let i=rings-1;i>=0;i--){
   const r0=reach*i/rings,r1=reach*(i+1)/rings,mid=(r0+r1)/2;
   const radius=r=>reach*scale*Math.pow(r/reach,1+.64*pull);
   const inner=radius(r0),outer=radius(r1),factor=radius(mid)/Math.max(mid,1);
   const twist=(2.1*q+4*pull)*(1-smooth(0,reach*1.05,mid));
   ctx.save();ctx.translate(CX,CY);ctx.beginPath();ctx.arc(0,0,outer+.9,0,2*Math.PI);
   if(inner>.9)ctx.arc(0,0,inner-.9,0,2*Math.PI,true);ctx.clip('evenodd');
   ctx.rotate(-twist);ctx.scale(factor,factor);ctx.drawImage(source,-CX,-CY,W,H);ctx.restore();
  }
  const envelope=smooth(0,.16,q)*(1-smooth(.83,1,q)),core=(8+39*smooth(0,.47,q))*(1-smooth(.83,1,q));
  if(core>1){
   ctx.save();ctx.translate(CX,CY);ctx.rotate(t*2.8);ctx.globalAlpha=envelope;
   for(let i=0;i<6;i++){
    ctx.rotate(Math.PI/3);ctx.strokeStyle=i%2?'#fd416f':'#9d64ff';ctx.lineWidth=1.4;ctx.beginPath();
    for(let j=0;j<=40;j++){const u=j/40,r=core+u*(110*scale+12),a=-u*2.2;const x=r*Math.cos(a),y=r*Math.sin(a);j?ctx.lineTo(x,y):ctx.moveTo(x,y);}
    ctx.stroke();
   }
   ctx.fillStyle='#030109';ctx.beginPath();ctx.arc(0,0,core,0,2*Math.PI);ctx.fill();
   ctx.strokeStyle='#f07cbe';ctx.lineWidth=2;ctx.stroke();ctx.restore();
  }
  ctx.globalAlpha=smooth(.88,1,q);ctx.fillStyle='#030109';ctx.fillRect(0,0,W,H);ctx.globalAlpha=1;
 }
 let last=-999,textureTime=-999,gpuTextureTime=-999;
 function render(ms){
  if(disposed)return;
  const t=Math.max(0,Math.min(5200,ms));
  if(t===last)return;last=t;
  const q=clamp((t-2850)/2350);
  // Freeze the actual visible storm frame when suction begins; subsequent pixels
  // derive from this frame, not a separate replacement image or text fade.
  const sampleTime=Math.min(t,2850);
  if(sampleTime!==textureTime){paintStorm(sampleTime);textureTime=sampleTime;}
  if(gl&&!gl.isContextLost()){
   gl.useProgram(program);gl.bindTexture(gl.TEXTURE_2D,tex);
   if(gpuTextureTime!==textureTime){gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,gl.RGBA,gl.UNSIGNED_BYTE,source);gpuTextureTime=textureTime;}
   gl.uniform1f(uniforms.progress,q);gl.uniform1f(uniforms.time,t/1000);
   gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
  }else{if(gl)useFallback();fallbackDraw(q,t/1000);}
 }
 function dispose(){if(disposed)return;disposed=true;cleanGL();source.width=source.height=1;}
 render(0);
 return {render,dispose};
}

// Authored, deterministic scene choreography. One 2x-resolution canvas per active scene;
// no image downloads, no game-state changes, no per-frame allocation of DOM nodes.
const awDirectKeys=new Set(['minerva','cold-case','braidwood','yeonhwa','fenrir','first-wing','solar-codex','chancellor','chifuyu']);
function attachAwakeningDirect(host,p){
 const canvas=host.querySelector('.aw-direct-image');
 if(!canvas||typeof canvas.getContext!=='function')return null;
 const ctx=canvas.getContext('2d');if(!ctx)return null;
 const W=640,H=400,D=2,PI=Math.PI,TAU=PI*2;
 const buffer=document.createElement('canvas');buffer.width=1280;buffer.height=800;
 const off=buffer.getContext('2d');if(!off)return null;
 let g=ctx,dead=false,last=-1;
 const clamp=x=>Math.max(0,Math.min(1,x)),mix=(a,b,u)=>a+(b-a)*u;
 const E=(t,a,b)=>{let u=clamp((t-a)/(b-a));return u*u*(3-2*u);};
 const ease=x=>1-Math.pow(1-clamp(x),3);
 const pulse=(t,a,b)=>Math.sin(PI*clamp((t-a)/(b-a)));
 const random=awRandom(983+Array.from(p.key).reduce((s,c)=>s+c.charCodeAt(0),0));
 const rand=(a,b)=>mix(a,b,random());
 const dots=Array.from({length:52},()=>({x:rand(0,W),y:rand(0,H),v:rand(25,120),r:rand(.6,2.1),a:rand(.15,.62),a0:rand(0,TAU)}));
 const save=fn=>{g.save();fn();g.restore();};
 const opacity=(a,fn)=>{if(a<=0)return;save(()=>{g.globalAlpha*=clamp(a);fn();});};
 const path=(pts,stroke,w=1,closed=false,fill=null)=>{if(!pts.length)return;g.beginPath();g.moveTo(...pts[0]);for(let i=1;i<pts.length;i++)g.lineTo(...pts[i]);if(closed)g.closePath();if(fill){g.fillStyle=fill;g.fill();}if(stroke){g.strokeStyle=stroke;g.lineWidth=w;g.stroke();}};
 const poly=(pts,fill,stroke=null,w=1)=>path(pts,stroke,w,true,fill);
 const line=(x1,y1,x2,y2,c,w=1)=>path([[x1,y1],[x2,y2]],c,w);
 const disk=(x,y,r,c,stroke=null,w=1)=>{g.beginPath();g.arc(x,y,r,0,TAU);if(c){g.fillStyle=c;g.fill();}if(stroke){g.strokeStyle=stroke;g.lineWidth=w;g.stroke();}};
 const ellipse=(x,y,rx,ry,rot,stroke,w=1,fill=null)=>{g.beginPath();g.ellipse(x,y,Math.max(.1,rx),Math.max(.1,ry),rot,0,TAU);if(fill){g.fillStyle=fill;g.fill();}if(stroke){g.strokeStyle=stroke;g.lineWidth=w;g.stroke();}};
 const halo=(x,y,r,color,alpha=1)=>opacity(alpha,()=>{const q=g.createRadialGradient(x,y,0,x,y,r);q.addColorStop(0,color);q.addColorStop(1,'#00000000');disk(x,y,r,q);});
 const glowLine=(x1,y1,x2,y2,c,w,alpha=1)=>opacity(alpha,()=>{opacity(.14,()=>line(x1,y1,x2,y2,c,w*4));opacity(.34,()=>line(x1,y1,x2,y2,c,w*1.9));line(x1,y1,x2,y2,c,w);line(x1,y1,x2,y2,'#fff8ec',Math.max(.6,w*.18));});
 function bg(inner,outer='#08090d',x=320,y=190){
  const a=g.createRadialGradient(x,y,5,x,y,370);a.addColorStop(0,inner);a.addColorStop(1,outer);g.fillStyle=a;g.fillRect(0,0,W,H);
 }
 function quote(text,t,a,b,o={}){
  const amt=E(t,a,a+180)*(1-E(t,b-160,b));if(amt<=0)return;
  opacity(amt,()=>{g.textAlign='center';g.textBaseline='middle';g.font='700 '+(o.size||27)+'px system-ui, "Malgun Gothic", "Noto Sans KR", sans-serif';g.fillStyle=o.color||'#f7f8ff';g.shadowColor=o.glow||p.accent;g.shadowBlur=11;
   const lines=text.split('\n'),y=o.y||200;lines.forEach((l,i)=>g.fillText(l,320,y+(i-(lines.length-1)/2)*(o.size||27)*1.44,590));g.shadowBlur=0;
  });
 }
 function flash(t,a,b,col='#fff',strength=.7){opacity(pulse(t,a,b)*strength,()=>{g.fillStyle=col;g.fillRect(0,0,W,H);});}
 function cross(x,y,r,c='#fff',a=1){
  opacity(a,()=>{halo(x,y,r*2,c,.20);poly([[x,y-r],[x+2,y-2],[x+r,y],[x+2,y+2],[x,y+r],[x-2,y+2],[x-r,y],[x-2,y-2]],c);});
 }
 function travelSlash(t,a,b,x0,y0,x1,y1,col,thick){
  if(t<a||t>b)return;
  let u=clamp((t-a)/(b-a)),lead=ease(u*2.4),tail=E(u,.34,1),dx=x1-x0,dy=y1-y0,L=Math.hypot(dx,dy),nx=-dy/L,ny=dx/L;
  const i=mix(tail,lead,.38),x=mix(x0,x1,i),y=mix(y0,y1,i),sx=mix(x0,x1,tail),sy=mix(y0,y1,tail),ex=mix(x0,x1,lead),ey=mix(y0,y1,lead);
  opacity(1-E(u,.69,1),()=>{halo(x,y,thick*3,col,.15);poly([[sx,sy],[x+nx*thick,y+ny*thick],[ex,ey],[x-nx*thick*.52,y-ny*thick*.52]],col);poly([[sx,sy],[x+nx*thick*.24,y+ny*thick*.24],[ex,ey],[x-nx*thick*.25,y-ny*thick*.25]],'#effcff');});
 }
 function embers(t,amount=1,color='#ff9a41'){
  opacity(amount,()=>dots.forEach((d,i)=>{const x=(d.x+t*d.v*.00019)%690-25,y=((d.y-t*d.v*.001)%460+460)%460-30;opacity(d.a,()=>{line(x,y,x-4-d.r*1.6,y+4,color,d.r*.65);disk(x,y,d.r*.48,i%4===0?'#ffe6a1':color);});}));
 }
 // Actual glass panels use the previous complete image as their texture. Only these
 // scenes allocate a single reusable snapshot, never a new canvas on each frame.
 let pictureTag=null;
 function fracture(t,a,b,key,paint,cx=320,cy=200){
  if(t<a||t>=b)return;
  if(pictureTag!==key){const prev=g;g=off;g.setTransform(D,0,0,D,0,0);g.globalAlpha=1;paint();g=prev;pictureTag=key;}
  const v=clamp((t-a)/(b-a)),u=v*v;
  const edge=[[0,0],[155,0],[351,0],[640,0],[640,138],[640,400],[480,400],[270,400],[0,400],[0,260],[0,100]];
  edge.forEach((P,i)=>{let Q=edge[(i+1)%edge.length],mx=(cx+P[0]+Q[0])/3,my=(cy+P[1]+Q[1])/3,dx=mx-cx,dy=my-cy;
   opacity(1-E(v,.58,1),()=>{g.translate(mx+dx*u*.7,my+dy*u*.8+150*u);g.rotate((i%2?1:-1)*v*.42);g.translate(-mx,-my);
    g.beginPath();g.moveTo(cx,cy);g.lineTo(...P);g.lineTo(...Q);g.closePath();g.clip();g.drawImage(buffer,0,0,W,H);path([[cx,cy],P,Q],'#e8e8f2',1.1,true);
   });
  });
 }
 const caption={
  minerva:'전술 무장 시스템 전개.\n아이기스 온라인!', 'cold-case':'기동목적은, 인류 수호',braidwood:'이머전시 콜, 앨리스 출격하겠다!',
  yeonhwa:'제 8식 전개, 적을 섬멸할게요.',fenrir:'전력으로 맞서겠어!', 'first-wing':'자, 뭐가 낚였나 봐야지?',
  'solar-codex':'날아라, 레일리!',chancellor:'우리는 무지한 자들의 이정표가 되리니.',chifuyu:'네 운명이 가진 모든 것을 보여봐라.'
 }[p.key];
 function minerva(t){
  bg('#13202b','#07090e');
  const drops=[[72,303,-.08],[194,329,.09],[316,300,-.04],[441,325,.08],[563,302,-.05]];
  if(t<3000){
   quote(caption,t,0,2850,{size:25,y:109,color:'#f0f7fc',glow:'#5eabc6'});
   drops.forEach(([x,y,angle],i)=>{
    const a=1080+i*135,hit=a+155;if(t<a)return;let k=clamp((t-a)/155),z=-440*(1-k*k);
    opacity(1-E(t,2680,3000),()=>{save(()=>{g.translate(x,y+z);g.rotate(angle);
      const met=g.createLinearGradient(-20,0,20,0);met.addColorStop(0,'#151c25');met.addColorStop(.45,'#7a8591');met.addColorStop(.57,'#b4b6b4');met.addColorStop(1,'#303b49');
      poly([[-7,-119],[8,-119],[17,-99],[19,-22],[11,-5],[0,0],[-12,-5],[-18,-24],[-19,-98]],met,'#aab4bd',.9);
      poly([[-12,-93],[10,-93],[10,-51],[-12,-51]],'#9d8660','#dfc79a',1);
      poly([[-15,-28],[16,-28],[20,-18],[12,-9],[-13,-9],[-20,-18]],'#232c35','#a9b6c0',1);
      line(-7,-109,-7,-32,'#e0d0a5',1.6);line(3,-83,3,-59,'#f1c47b',1);
     });
     if(t>=hit){let f=clamp((t-hit)/530);poly([[x-35,y+3],[x-29,y-4],[x-17,y-2],[x-12,y-11],[x,y-6],[x+13,y-12],[x+21,y-3],[x+35,y+2]],'#4b4c4a','#797c75',.8);
       opacity(1-f,()=>{for(let j=0;j<8;j++){let dx=(j-3.5)*8;let px=x+dx*(1+f),py=y-5-Math.sin(f*PI)*((j%4)+2)*11;poly([[px,py],[px+5,py-2],[px+3,py+4]],'#8b918b');}ellipse(x,y+2,32+f*25,6+f*8,0,'#a0a39b',1);});
     }
    });
   });
  }
  if(t>=2620&&t<3490){let u=clamp((t-2620)/870),len=ease(u*3.1),alpha=1-E(u,.53,1);
   opacity(alpha,()=>{g.translate(-70,-25);g.rotate(.52);const w=950*len;
    const col=g.createLinearGradient(0,-90,0,90);col.addColorStop(0,'#51bcff00');col.addColorStop(.22,'#73cfffb0');col.addColorStop(.42,'#d5f8ff');col.addColorStop(.58,'#fff');col.addColorStop(.78,'#73cfffaf');col.addColorStop(1,'#51bcff00');
    g.fillStyle=col;g.fillRect(0,-90,w,180);line(0,-17,w,-17,'#c7f5ff',2);line(0,14,w,14,'#e6fdff',3);
   });
   flash(t,2790,3550,'#e1f7ff',.95);
  }
  if(t>=3640){opacity(E(t,3640,4010),()=>{g.strokeStyle='#70bcf3';g.lineWidth=1;g.setLineDash([6,5]);g.strokeRect(107,122,426,156);g.setLineDash([]);for(const [x,y,sx,sy] of [[94,110,1,1],[546,110,-1,1],[94,290,1,-1],[546,290,-1,-1]])path([[x,y+sy*24],[x,y],[x+sx*32,y]],'#9bd0fd',1.5);line(320,101,320,112,'#7ebdff',1);line(320,288,320,299,'#7ebdff',1);});}
 }
 function horizon(t){
  bg('#102a40','#04080e');
  quote(caption,t,0,1700,{size:30,glow:'#6acfff'});
  if(t>1740&&t<2850){let k=E(t,1740,2160),a=1-E(t,2470,2670);
   opacity(a,()=>{g.translate(320,200);g.scale(.16+k*.84,.16+k*.84);
    halo(0,0,135,'#3faaff',.26);
    poly([[0,-76],[46,0],[0,76],[-46,0]],'#285de9','#8ee8ff',2);poly([[0,-57],[27,0],[0,57],[-27,0]],'#71dfff','#e2ffff',1.4);poly([[0,-35],[14,0],[0,35],[-14,0]],'#ecffff');
    line(-95,0,-51,0,'#63caff',1.3);line(51,0,95,0,'#63caff',1.3);line(0,-115,0,-80,'#c0f5ff',1.1);
   });
  }
  flash(t,2430,2960,'#d9fcff',.96);
  travelSlash(t,2900,3700,-45,200,690,200,'#299eff',29);
  if(t>3030&&t<3760){const u=E(t,3030,3560);opacity((1-E(t,3400,3760))*.8,()=>{glowLine(0,200,640*u,200,'#6fe7ff',5);for(let i=0;i<10;i++){const x=30+i*63;if(x>640*u)break;line(x,198,x+42,189-i%3*6,'#54b7f7',1.1);}});}
  if(t>3670)opacity(E(t,3670,4100),()=>{const grad=g.createLinearGradient(0,0,640,0);grad.addColorStop(0,'#2370dc00');grad.addColorStop(.5,'#4dbeff65');grad.addColorStop(1,'#2370dc00');line(60,219,580,219,grad,1);});
 }
 function alice(t){
  bg('#2e130b','#080506');embers(t,t<3900?.72:.22);
  quote(caption,t,0,2370,{size:26,glow:'#b42a19'});
  if(t>=2250&&t<3090){let u=clamp((t-2250)/840),x=650*ease(u*1.4);glowLine(-15,200,x,200,'#ff6d1c',5,1-E(u,.7,1));halo(x,200,48,'#ffb744',.44);
   opacity(1-E(u,.65,1),()=>{for(let i=0;i<24;i++){let px=x-i*17;if(px<0)break;let q=(i%5-2)*8+(i%2?1:-1)*u*i;line(px,200+q,px-14,200+q+6,'#ff9a3b',1.5);}});
  }
  if(t>=2960&&t<3710){
   let u=clamp((t-2960)/750),x=mix(174,495,ease(u)),y=mix(395,49,ease(u)),a=1-E(u,.5,1);
   opacity(a,()=>{save(()=>{g.translate(x,y);g.rotate(-.77);const col=g.createLinearGradient(-177,0,28,0);col.addColorStop(0,'#e23c0800');col.addColorStop(.6,'#ff6423a0');col.addColorStop(.89,'#ffd06a');col.addColorStop(1,'#fff5ca');
    // Punch through the target, not a decorative diagonal slash.
    poly([[-225,0],[-142,-11],[-113,-40],[-49,-45],[4,-27],[38,0],[4,25],[-44,47],[-98,30],[-144,15]],col);
    poly([[-177,0],[-75,-10],[-15,-17],[25,0],[-15,17],[-75,10]],'#ffedab');
    halo(0,0,74,'#ff8c28',.52);
   });});
  }
  if(t>=3220&&t<4010){const u=E(t,3220,4010),a=(1-u)*.91;opacity(a,()=>{for(let j=0;j<3;j++){let r=18+u*190+j*20;ellipse(348,199,r,r*.42,-.77,j===0?'#fff2c7':j===1?'#ff8032':'#ad2518',3-j*.7);}halo(348,199,130,'#ff7c24',.35);if(u<.85)for(let j=0;j<10;j++){const a=-.77+(j-4.5)*.16,rr=24+u*170;glowLine(348+Math.cos(a)*rr,199+Math.sin(a)*rr,348+Math.cos(a)*(rr+24),199+Math.sin(a)*(rr+24),'#ffac4d',1.4,.46);}});}
  if(t>=3130&&t<3620){let v=E(t,3130,3620),a=1-v;opacity(a,()=>{halo(345,200,132,'#ff6d17',.40);halo(345,200,44,'#fff2b2',.7);for(let j=0;j<19;j++){const d=dots[j],ang=d.a0,rr=v*(43+d.v*.82);const x=345+Math.cos(ang)*rr,y=200+Math.sin(ang)*rr*.72;glowLine(x,y,x+Math.cos(ang)*(9+d.r*7),y+Math.sin(ang)*(9+d.r*7),'#ffb649',.9+d.r*.55,.72);}});}
  flash(t,3310,3690,'#ffc45f',.35);
  if(t>3870){const a=E(t,3870,4250);opacity(a,()=>{halo(186,147,72,'#ff3121',.22);halo(454,147,72,'#ff3121',.22);
   for(const s of [-1,1])save(()=>{g.translate(320,144);g.scale(s,1);poly([[53,-7],[107,-19],[208,-29],[169,5],[113,13],[78,9]],'#9f1b15','#fc6b4a',1.1);poly([[88,-5],[112,-10],[179,-22],[162,0],[117,7]],'#ff5941');poly([[125,-11],[134,-5],[131,7],[124,-2]],'#1d0906');});
  });}
 }
 // Cubic Catmull-Rom centerline: continuous original inky serpentine silhouette.
 const knots=[[62,332],[140,345],[211,293],[146,237],[221,178],[346,218],[406,161],[478,102],[530,117],[532,149]];
 const spine=[];
 for(let j=0;j<knots.length-1;j++){const a=knots[Math.max(0,j-1)],b=knots[j],c=knots[j+1],d=knots[Math.min(knots.length-1,j+2)];for(let i=0;i<15;i++){let u=i/15,u2=u*u,u3=u2*u;
 spine.push([0,1].map(k=>.5*((2*b[k])+(-a[k]+c[k])*u+(2*a[k]-5*b[k]+4*c[k]-d[k])*u2+(-a[k]+3*b[k]-3*c[k]+d[k])*u3)));}}
 spine.push(knots.at(-1));
 function dragon(draw,trace=false){
  let n=Math.max(2,Math.floor(draw*(spine.length-1))+1);const pts=spine.slice(0,n);
  if(trace){path(pts,'#b7b9bb',2.5);return;}
  const L=[],R=[];
  pts.forEach(([x,y],i)=>{const a=spine[Math.max(i-1,0)],b=spine[Math.min(i+1,spine.length-1)],dx=b[0]-a[0],dy=b[1]-a[1],l=Math.hypot(dx,dy)||1,u=i/(spine.length-1),w=(2+18*Math.sin(PI*u*.82))*(.93+.065*Math.sin(i*.91));L.push([x-dy/l*w,y+dx/l*w]);R.push([x+dy/l*w,y-dx/l*w]);});
  poly([...L,...R.reverse()],'#111317','#aeb0b0',.7);path(pts,'#3c4144',2.4);
  // Brush grain follows the same spine; no detached body sections.
  for(let i=4;i<n-4;i+=3){let [x,y]=spine[i],a=spine[i-2],b=spine[i+2],dx=b[0]-a[0],dy=b[1]-a[1],ll=Math.hypot(dx,dy)||1,nx=-dy/ll,ny=dx/ll;opacity(.22,()=>{line(x-nx*7-dx*.12,y-ny*7-dy*.12,x+nx*8+dx*.12,y+ny*8+dy*.12,'#a5a9aa',.7);});}
  if(draw>.87)opacity(E(draw,.87,1),()=>{save(()=>{g.translate(532,149);g.rotate(-.30);g.scale(1.14,1.14);
   poly([[-11,8],[-17,-8],[-15,-21],[-27,-42],[-5,-29],[7,-17],[22,-27],[17,-7],[42,2],[47,12],[30,17],[42,24],[20,26],[4,19],[-5,18]],'#111419','#96989b',1);
   poly([[11,-6],[25,-2],[16,2]],'#e2e4e3');path([[25,18],[37,16]],'#93979b',1.1);
   path([[-2,-18],[-15,-36],[-8,-46]],'#b7b8b9',1.5);path([[32,20],[48,29],[58,25]],'#8b8d8f',1);
  });});
 }
 function yeonBase(t){bg('#646668','#24252a');quote(caption,t,0,2450,{size:27,color:'#f0f0ee',glow:'#969a9d'});
   if(t>2080&&t<2590)opacity(1-E(t,2420,2590),()=>dragon(E(t,2080,2410),true));
   if(t>2360)dragon(E(t,2360,2860));
 }
 function yeonhwa(t){
  if(t<3320){yeonBase(t);if(t>3080)travelSlash(t,3080,3680,473,-50,158,450,'#e3e6e5',9);}
  else{bg('#202327','#07090c');fracture(t,3320,4200,'yeon',()=>yeonBase(3050),310,205);travelSlash(t,3080,3680,473,-50,158,450,'#e3e6e5',9);flash(t,3310,3710,'#e6e9e8',.66);}
 }
 function fenBase(t){
  bg('#24180a','#040403');quote(caption,t,0,2500,{size:31,color:'#fff2d7',glow:'#e48c1c'});
  if(t>2260&&t<3440){let p=E(t,2260,3200),x=15+625*p;glowLine(0,200,x,200,'#ffb42f',3.6,1-E(t,3200,3440));halo(x,200,28,'#ffd155',.65);
   for(let i=0;i<27;i++){const u=p*640-i*24;if(u<0)break;const d=dots[i],age=i/27;opacity((1-age)*(1-E(t,3200,3440)),()=>{line(u,200+d.a0*5*Math.sin(i+6*p),u-7,194+d.a0*7,'#ffbe44',1.4);});}
  }
 }
 function fenrir(t){
  fenBase(t);
  if(t>=3250&&t<4320){
   let u=E(t,3250,4000),a=1-E(t,4010,4320);
   opacity(u*.74,()=>{g.fillStyle='#040302';g.fillRect(0,0,W,H);});
   opacity(a,()=>{for(let i=0;i<4;i++){const v=E(t,3250+i*58,3760+i*49),x=118+i*91,y=-30;
    if(v<=0)continue;
    save(()=>{g.translate(x,y);g.rotate(-.48);g.beginPath();g.rect(-60,0,125,560*v);g.clip();
     const gold=g.createLinearGradient(-18,0,24,0);gold.addColorStop(0,'#f2901700');gold.addColorStop(.37,'#ffbd39');gold.addColorStop(.46,'#fff9d6');gold.addColorStop(.65,'#ff9d17');gold.addColorStop(1,'#ec830000');
     poly([[-21,-5],[8,21],[17,103],[9,181],[19,251],[7,330],[4,420],[-6,477],[-9,384],[-21,274],[-13,194],[-22,105]],gold);
     poly([[-8,12],[2,40],[6,120],[1,193],[10,251],[1,335],[-1,448],[-5,355],[-12,265],[-8,175],[-12,98]],'#080604');
    });
   }});
   // Black field actually replaces the slashed image, rather than a wolf silhouette.
   flash(t,3580,4020,'#ffd676',.23);
  }
  if(t>=4110){bg('#21170a','#050403');embers(t,.20,'#ffcb55');}
 }
 function amyBase(t){bg('#291421','#08060a');quote(caption,t,0,3030,{size:28,glow:'#e05b91'});
  const anchor=[68,337];const ends=[[225,-12],[374,-10],[528,0],[649,46],[651,130],[653,239],[576,402],[265,409]];
  const pull=E(t,2550,3040),ax=mix(286,anchor[0],pull),ay=mix(199,anchor[1],pull);
  if(t>850){ends.forEach(([x,y],i)=>{let v=E(t,890+i*48,1510+i*48),ex=mix(ax,x,v),ey=mix(ay,y,v);
   opacity(.84,()=>{g.beginPath();g.moveTo(ax+(i%3-1)*8*(1-pull),ay+(i%3-1)*10*(1-pull));g.quadraticCurveTo(mix(ax,ex,.49)+18*(1-pull),mix(ay,ey,.51)+37*(1-pull),ex,ey);g.strokeStyle='#e97cae';g.lineWidth=1.25;g.stroke();g.strokeStyle='#fff2fb';g.lineWidth=.42;g.stroke();});});
   cross(ax,ay,8,'#ffb3d3',.68);
  }
 }
 function amy(t){
  if(t<3420){amyBase(t);}else{bg('#200b18','#050408');fracture(t,3420,4190,'amy',()=>amyBase(3035),139,309);}
  const cuts=[[-20,36,650,300],[650,-5,-15,367],[500,-10,120,416],[-12,180,653,79],[650,355,55,-10],[28,420,470,-10],[655,196,-10,262]];
  cuts.forEach((a,i)=>travelSlash(t,3020+i*57,3440+i*57,...a,'#f98db5',2.6));
  flash(t,3510,3900,'#ffe3f2',.48);
 }
 function bird(t,x,y,scale=1){save(()=>{g.translate(x,y);g.scale(scale,scale);
   for(const s of [-1,1]){save(()=>{g.scale(s,1);const f=Math.sin(t*.0087+(s>0?.8:0))*.11+Math.sin(t*.0141+s)*.038+Math.sin(t*.0031)*.046;g.rotate(f);
    const grad=g.createLinearGradient(0,0,-155,-72);grad.addColorStop(0,'#ff8d22');grad.addColorStop(.55,'#ffd376');grad.addColorStop(1,'#fff0bb');
    g.beginPath();g.moveTo(-5,4);g.bezierCurveTo(-42,-39,-91,-72,-155,-58);g.lineTo(-120,-36);g.lineTo(-137,-22);g.lineTo(-104,-20);g.lineTo(-119,-3);g.lineTo(-82,-7);g.lineTo(-93,14);g.lineTo(-55,8);g.lineTo(-65,28);g.lineTo(-29,16);g.closePath();g.fillStyle=grad;g.fill();g.strokeStyle='#ffe5ad';g.lineWidth=1;g.stroke();
    for(let i=0;i<5;i++)path([[-8,4],[-45-i*11,-14-i*7],[-83-i*13,-16-i*9]],'#f08b28',.85);
   });}
   poly([[0,-45],[13,-21],[27,-8],[13,3],[8,27],[0,46],[-8,27],[-13,3],[-27,-8],[-13,-21]],'#ffb94d','#ffe5b0',1.5);
   poly([[0,-45],[17,-29],[2,-24]],'#fff2c2');poly([[-8,25],[0,65],[8,25]],'#ffc45d');
  });}
 function sun(t,x,y,alpha=1){opacity(alpha,()=>{halo(x,y,95,'#ff9a2b',.20);save(()=>{g.translate(x,y);g.rotate((t-4380)*.00044);
    for(let i=0;i<24;i++){let a=i*TAU/24,r=i%2?66:83;g.save();g.rotate(a);poly([[-4,-48],[0,-r],[4,-48]],i%2?'#f89a33':'#ffd078');g.restore();}
   });const q=g.createRadialGradient(x-10,y-12,2,x,y,48);q.addColorStop(0,'#fff0c4');q.addColorStop(.5,'#ffbd59');q.addColorStop(1,'#f48e2f');disk(x,y,46,q,'#ffe2a0',1.5);disk(x,y,39,null,'#ffeac166',.8);});}
 function yuna(t){
  bg('#39200e','#0c0704');embers(t,.27,'#f4b64e');
  quote(caption,t,0,2250,{size:31,y:220,glow:'#ffab42'});
  if(t>=1170&&t<4440){opacity(E(t,1170,1710)*(1-E(t,4110,4440)),()=>{save(()=>{g.translate(320,164);g.rotate(t*.00014);disk(0,0,108,null,'#f6ab5a8a',1.2);disk(0,0,98,null,'#f8c2745c',.8);for(let i=0;i<12;i++){let a=i*TAU/12;line(Math.cos(a)*100,Math.sin(a)*100,Math.cos(a)*113,Math.sin(a)*113,'#f7bf70',1.4);}poly([[0,-97],[84,49],[-84,49]],null,'#e4a1538f',.8);});});}
  if(t>=2090&&t<4490)opacity(E(t,2090,2640)*(1-E(t,4230,4490)),()=>bird(t,320,160,.78+.22*E(t,2090,2540)));
  quote('소환 완료!',t,2700,4180,{size:25,y:293,color:'#ffe3a1',glow:'#ef922b'});
  if(t>=2770&&t<4130)opacity(E(t,2770,3000)*(1-E(t,3970,4130)),()=>{g.font='600 10px system-ui,sans-serif';g.textAlign='center';g.fillStyle='#ffc87f';g.fillText('레일리',320,262);});
  if(t>=4420)sun(t,320,141,E(t,4420,4820));flash(t,4370,4780,'#ffe8a7',.68);
 }
 function clock(t){
  bg('#183140','#070b10');quote(caption,t,0,2300,{size:26,color:'#ebfaff',glow:'#9ad8f8'});
  let appear=E(t,2240,2670);if(appear<=0)return;
  const freeze=E(t,5220,5950),r=123;
  opacity(appear,()=>{halo(320,200,165,'#78d7ff',.12);save(()=>{g.translate(320,200);g.scale(.84+appear*.16,.84+appear*.16);disk(0,0,r,'#0d202b','#b5dfed',2);disk(0,0,r-7,null,'#e3f7ff',1.2);disk(0,0,91,null,'#4c8298',.7);
   for(let i=0;i<60;i++){let a=i*TAU/60-PI/2,x=Math.cos(a),y=Math.sin(a);line(x*112,y*112,x*(i%5?107:101),y*(i%5?107:101),i%5?'#64899b':'#e0f7ff',i%5?.7:1.6);}
   g.font='500 12px Georgia,serif';g.textAlign='center';g.textBaseline='middle';g.fillStyle='#d5edf4';
   for(let i=1;i<=12;i++){let a=i*TAU/12-PI/2;g.fillText(String(i),Math.cos(a)*83,Math.sin(a)*83);}
   const elapsed=Math.max(0,Math.min(3,Math.floor((t-2440)/1000))),sec=elapsed*TAU/60-PI/2;
   line(0,0,-28,-41,'#e9f9ff',4);line(0,0,48,-16,'#e5f7ff',2.5);line(-Math.cos(sec)*14,-Math.sin(sec)*14,Math.cos(sec)*96,Math.sin(sec)*96,'#9de1fa',1.6);disk(0,0,4,'#daeef6');
   if(freeze>0){opacity(freeze*.43,()=>{disk(0,0,r-2,'#b8e8ff99');});
    for(let i=0;i<12;i++){const a=i*TAU/12;save(()=>{g.rotate(a);let f=freeze;path([[0,-122],[-9,-104],[3,-78],[-10,-72*f]],'#cbf5ff',1.12);path([[-9,-104],[-25,-105]],'#d2f1ff',.7);});}}
  });
  // 6 o'clock first, then symmetric pairs, 12 o'clock exactly when freeze completes.
  for(let i=0;i<12;i++){let angle=i*TAU/12-PI/2,d=Math.min(Math.abs(i-6),12-Math.abs(i-6)),at=i===0?5950:2470+d*600;
   if(t>=at){const a=E(t,at-1,at+130);cross(320+Math.cos(angle)*143,200+Math.sin(angle)*143,(i===0?13:9)*Math.max(.15,a),'#e2faff',a);}}
  });
 }
 function regina(t){
  if(t<6240)clock(t);else{bg('#102532','#05090d');fracture(t,6240,6740,'clock',()=>clock(6220),320,200);}
  flash(t,6210,6650,'#d8f6ff',.55);
 }
 function crest(){save(()=>{g.translate(320,155);disk(0,0,58,null,'#c33d45',1.4);disk(0,0,51,null,'#7d2029',.8);
  for(let i=0;i<5;i++){g.save();g.rotate(i*TAU/5);g.beginPath();g.moveTo(0,-7);g.bezierCurveTo(-21,-17,-23,-35,0,-46);g.bezierCurveTo(23,-35,21,-17,0,-7);g.fillStyle='#50151d';g.fill();g.strokeStyle='#d1585d';g.lineWidth=1.25;g.stroke();line(0,-12,0,-38,'#ad4048',.8);g.restore();}disk(0,0,5,'#bd4952');});}
 function torii(y){save(()=>{g.translate(0,y);const fill='#351017',red='#a43b42';poly([[106,87],[169,78],[320,83],[470,78],[534,87],[526,109],[320,105],[114,109]],'#440f18',red,1.4);poly([[143,126],[497,126],[497,140],[143,140]],fill,red,1.3);
  poly([[186,109],[213,109],[204,359],[182,359]],fill,red,1.3);poly([[427,109],[454,109],[458,359],[436,359]],fill,red,1.3);poly([[173,351],[214,351],[214,366],[173,366]],'#2b0d12',red);poly([[426,351],[467,351],[467,366],[426,366]],'#2b0d12',red);poly([[308,109],[332,109],[332,145],[308,145]],fill,red);
 });}
 function chiBase(t){bg('#290c14','#050407');quote(caption,t,0,2430,{size:28,glow:'#b63843'});if(t>1570)opacity(E(t,1570,2000),()=>crest());if(t>2180)opacity(E(t,2180,2400),()=>torii(400*(1-E(t,2180,3350))));}
 function chi(t){
  if(t<3720){chiBase(t);}else{bg('#200b12','#050407');
   // The gate disappears with actual split screen pieces; moon only after the cut.
   fracture(t,3720,4610,'gate',()=>chiBase(3470),320,195);
  }
  const slashes=[[655,14,-14,386],[-12,70,653,290],[390,-20,244,420],[12,352,645,62],[660,200,-20,200]];
  slashes.forEach((a,i)=>travelSlash(t,3480+i*87,3940+i*87,...a,'#ef455c',7));
  flash(t,4010,4420,'#f9c5ca',.5);
  if(t>=4440){const a=E(t,4440,4860),y=mix(270,127,a);opacity(a,()=>{halo(320,y,141,'#db2d47',.28);const moon=g.createRadialGradient(288,y-30,10,320,y,103);moon.addColorStop(0,'#fcfeff');moon.addColorStop(.72,'#cbd0dc');moon.addColorStop(1,'#8c94a5');disk(320,y,95,moon,'#ec5061',2.8);opacity(.12,()=>{ellipse(291,y-23,23,15,-.3,null,1,'#9097a4');ellipse(349,y+20,30,17,.3,null,1,'#757c8b');ellipse(333,y-42,17,13,.4,null,1,'#7a8291');});
   });}
 }
 const renderers={minerva,'cold-case':horizon,braidwood:alice,yeonhwa,fenrir,'first-wing':amy,'solar-codex':yuna,chancellor:regina,chifuyu:chi};
 const paint=renderers[p.key];if(!paint)return null;
 function render(ms){if(dead)return;const t=Math.max(0,Math.min(p.duration,ms));if(last===t)return;last=t;g=ctx;g.setTransform(D,0,0,D,0,0);g.globalAlpha=1;g.lineCap='round';g.lineJoin='round';paint(t);}
 function dispose(){if(dead)return;dead=true;buffer.width=buffer.height=1;}
 render(0);return {render,dispose};
}
function attachAwakeningCanvas(host,p){
 if(hasApprovedAwakening(p))return attachApprovedAwakening(host,p);
 if(p.key==='kresnik')return attachKresnikAbsorption(host);
 if(awDirectKeys.has(p.key))return attachAwakeningDirect(host,p);
 return null;
}

const awakeningPresentationQueue = [];
let awakeningPresentationActive = false;
function queueAwakeningPresentation(characterId) {
 const p=getAwakeningPresentation(characterId);
 if(!p)return;
 awakeningPresentationQueue.push(p);
 if(!awakeningPresentationActive) playNextAwakeningPresentation();
}
// The optional, original foley asset is embedded once so the game/preview use the same source. 
const awakeningSnapData = 'data:audio/wav;base64,UklGRgZeAABXQVZFZm10IBAAAAABAAEAwF0AAIC7AAACABAATElTVBoAAABJTkZPSVNGVA0AAABMYXZmNjEuNy4xMDMAAGRhdGHAXQAABwAGAAUABgAGAAYABgAFAAYABwAFAAcABgAGAAYABwAHAAYABwAGAAYABwAHAAcABgAHAAcABwAHAAYABgAHAAcABgAGAAcABwAHAAYACAAGAAcABwAHAAcABwAHAAcABwAGAAcABwAHAAcACAAIAAcABwAHAAcABwAIAAcABgAHAAgABwAIAAgABwAHAAYABwAHAAYABwAGAAcABwAHAAYABwAHAAgABwAHAAcABwAIAAcABwAHAAcABwAGAAcABwAHAAgABwAHAAgACAAGAAcABwAHAAgABgAIAAgABwAHAAcABgAGAAcABwAHAAcABwAHAAgABwAHAAcACAAHAAYABwAHAAcABwAIAAcABgAIAAcABwAHAAcABwAHAAcABwAHAAYABwAGAAcACAAHAAcABwAHAAcACAAHAAcABwAHAAgACAAHAAYABwAHAAcABgAGAAcABwAHAAcABwAGAAYABwAGAAcABwAHAAYABwAGAAYABgAGAAcABgAGAAcABgAGAAYABgAHAAUABgAGAAcABgAHAAcABgAIAAYABwAHAAYABgAGAAcABwAFAAYABgAGAAgABgAGAAYABgAGAAcABwAFAAYABgAHAAcABQAHAAYABgAGAAcABwAHAAcABgAGAAYABwAGAAYABgAGAAcABgAGAAcABQAGAAYABgAHAAUABwAGAAYABwAGAAYABwAHAAYABgAFAAYABgAGAAYABgAGAAYABgAFAAcABgAFAAUABgAGAAYABQAHAAYABQAHAAcABgAFAAcABwAGAAYABgAHAAUABgAFAAYABgAGAAYABQAGAAYABQAGAAYABQAFAAUABgAGAAUABQAFAAYABAAGAAUABAAFAAUABQAFAAYABQAFAAQABgAFAAQABQAFAAYABgAFAAQABQAGAAUABQAFAAQABAAFAAQABAAFAAUABQAFAAUABQAEAAYABQAFAAUABAAFAAUABQAFAAUABAAEAAUABQAFAAUABQAFAAYABQAFAAUABAAFAAUABQAGAAUABQAFAAUABAAFAAYABQAEAAQABgAEAAUABAAFAAUABAAEAAQABQAEAAQABAAEAAQAAwAFAAUABAAFAAQABAAEAAQABAAFAAQABgAEAAQABQAFAAUABAAFAAMABAAFAAUABQAFAAUABQAFAAQABQAFAAQABAAEAAUABQAEAAQABAAEAAUABAAEAAQABQAFAAUABQAFAAUABQAFAAQABQAGAAQABAAEAAQABQAEAAQABAAEAAQABQAFAAQABQAEAAUABQAGAAUABQAFAAUABQAEAAUABQAFAAUABgAFAAQABgAFAAQABQAFAAQABgAGAAUABQAGAAUABAAGAAUABQAFAAQABgAFAAQABQAFAAQABQAFAAUABQAFAAUABQAEAAYABQAEAAUABQAFAAQABAAFAAUABAAFAAQABQAFAAUABQAFAAYABAAEAAUAAwAFAAUABQAFAAQABQAEAAUABAAEAAUABQAFAAQABQAFAAUABAAFAAUABAAEAAUABAAFAAQABQAEAAQABQAEAAUABAAFAAQABQAFAAQABQAFAAUABAAFAAUABQAEAAQABgAGAAQABQAFAAQABAAEAAUABgAEAAUABQAEAAUABgAGAAUABQAEAAUABQAGAAYABAAGAAUABQAFAAUABQAFAAYABAAFAAcABgAGAAUABgAFAAYABgAFAAUABgAFAAYABQAEAAYABQAFAAUABgAGAAUABQAFAAUABQAGAAUABAAFAAYABQAGAAUABQAFAAQABQAFAAQABQAEAAUABQAFAAUABQAGAAYABgAFAAUABQAGAAUABQAGAAYABQAEAAYABQAFAAcABQAGAAYABgAEAAUABQAGAAYABQAHAAcABgAGAAYABgAEAAYABgAGAAYABQAEAAYABQAFAAYABgAFAAUABgAGAAYABgAGAAUABQAHAAYABgAGAAYABgAGAAUABgAGAAUABgAFAAYABwAGAAYABgAGAAYABwAGAAYABgAFAAYABwAGAAUABwAGAAYABQAFAAYABgAGAAYABgAFAAUABwAGAAYABgAGAAUABgAFAAYABgAGAAYABQAFAAcABQAGAAYABQAGAAMABgAFAAYABQAGAAYABQAHAAUABQAHAAYABQAFAAYABgAFAAYABgAFAAcABQAGAAYABgAGAAYABwAFAAUABgAGAAYABQAHAAYABQAGAAYABgAGAAUABQAGAAQABQAFAAUABQAFAAYABQAFAAYABAAFAAUABgAGAAUABgAFAAUABgAGAAUABgAGAAYABgAEAAUABgAGAAUABAAGAAUABgAFAAYABQAFAAUABQAGAAYABQAGAAUABQAGAAYABgAEAAYABgAFAAUABgAGAAUABgAFAAYABgAGAAYABgAHAAcABgAHAAYABgAGAAYABwAGAAcABwAGAAcABQAHAAYABQAGAAYABQAGAAYABgAGAAQABwAGAAYABgAGAAcABgAGAAUABgAHAAYABgAFAAYABQAGAAYABgAHAAYABgAGAAYABgAEAAcABgAGAAYABgAGAAYABgAFAAYABQAFAAUABgAGAAYABgAGAAcABgAGAAYABgAHAAYABQAHAAYABgAGAAcABgAGAAYABgAFAAUABwAFAAYABQAGAAYABgAFAAUABwAGAAUABgAFAAYABQAGAAYABQAGAAUABgAGAAYABQAGAAYABwAFAAYABgAHAAYABQAHAAUABQAGAAYABgAGAAYABgAGAAUABgAGAAYABgAGAAcABgAGAAcABgAGAAcABgAGAAYABwAHAAcABwAGAAYABwAHAAYABwAIAAYABgAGAAYABgAGAAYABQAGAAYABgAGAAYABwAGAAYABgAIAAYABQAHAAYABwAFAAYABgAGAAYABgAGAAUABgAFAAUABgAFAAUABgAFAAUABgAGAAUABQAHAAYABgAGAAUABwAGAAYABwAHAAcABwAHAAcABgAHAAYABwAGAAgABgAGAAcABwAHAAYABgAHAAYABQAGAAYABgAGAAUABQAGAAYABQAFAAYABAAFAAYABgAGAAUABgAFAAYABQAFAAYABgAFAAUABQAGAAYABAAFAAUABQAFAAUABQAFAAUABgAFAAUABgAFAAYABgAGAAYABwAGAAUABwAGAAYABgAGAAcABgAGAAYABwAGAAYABwAHAAYABgAFAAcABwAFAAYABgAFAAYABgAGAAYABgAFAAUABQAFAAYABAAFAAYABQAFAAUABQAEAAUABAAEAAUABAAEAAQABQADAAUABQAEAAQABQAFAAUABAAEAAUABQAFAAUABgAFAAQABAAFAAQABAAFAAQABQAFAAUABAAFAAUABAAFAAMABAAEAAQABAAEAAQAAwAEAAQAAwAEAAQABAAEAAMAAwAEAAMAAwADAAQAAwACAAMAAwACAAMAAgACAAMABAACAAMAAgADAAMAAgADAAMAAgADAAMAAgABAAIAAwACAAIAAgABAAIAAgACAAIAAgACAAEAAgABAAEAAgABAAIAAQACAAEAAQABAAEAAQABAAEAAQABAAAAAQAAAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAAAAQAAAAEAAAAAAAIAAAAAAAEAAAD//wAAAQAAAP//AAABAP//AQD//////////wAA//8AAAAAAAAAAAEAAAAAAAAAAAAAAAEAAAABAAIAAAACAAAAAQACAAEAAQABAAIAAgABAAEAAQABAAIAAQABAAEAAQABAAIAAgABAAIAAwACAAMAAgADAAIAAgADAAIAAgACAAMAAgADAAMAAwACAAIAAQAAAAEAAQABAAQABAAEAAQAAgAAAPv/+//6//z/AwALABAADwALAP7/7//p/+v/9/8GABUAIQAeABkABgDk/8//1f/q//3/KQBHADMAJQAGAMz/r/+t/9H/FQBqAHUARQAfALP/d/+G/8X/PQCeAJAAQgATAK//W/9Z/3r/1v+nAGoBZAGiAFT/5/2H/bD+4QCoAnkCvAGSAAb+8fx7/eX+5gBpAuQCywEnAJf+5v3q/Xz+AQCgAW8CEwJ1ADH/Q/6j/Rv+GQBMAkkCnwLcABr+IP3g/Lb+DQBPA+kDRQJaAXz8Ov0n/jL8hv9+A6EEYQLdAVD/6vs5/Hr9QgBRAp0D6QGXAOL/df5L/gD+Ev92AcgBOwFwAFD/7P++/4v+C/29AAgCbAD6A7QCZ//U/cD8U/0V/r/+fAHoA80CTQLrAa0Aqv11++T71vtJ/gQFawjpBDkBR/3I+mz7Wf5FAJT/egLjAgICFgJmASoAzf0E/Vr7/vu9ADwEygTbBbQDQP9u+2H4SPrW/fwBegYTCB8FHgBX/Mn68/vJ/RoAGwEqAuUDpAN1AgEACP7q/JT7IPy//3EDlAUHBrkEAACZ/HT7TPl3/NP/hgKdBPMFKAZoAlgA+vsn+nX6F/0zAfMCMAY4BbIDNwJx/jD8gvsR/PX9WQGqBM0FMQXMAgf/xvwv+3H89/9IAx8E+wKQAkkBnf/g/bX9Hv6vALIEqARYAYz91fwa/rX+VgJ7BIUBv/9X/3f9z/w2/Q3+IgIWAwMBKQDt/1j6bPoT/V/5NAK4CgQDcv8D+Tb5yP8oBeAOKwyo/0ETsh2GDfDR57KI5pzxVQ+pRIFEsja1FoH0jtVaxPbXqesODvYldzUVKCsLXeqt0knPcNVv8EUJXCPJK9Uw2BuN8j7eftE921jtkgg0F5Ek/CUfEW/9BeAu2VXfi/IZBMkN/Bz4FO8GQfks7bzoL+6M/1YGgQpsDv4MBQWG/Q7/8/bZ9jcBxgbfCCwLGwN3/6n96/YR/X0ADAhBCEgGLgTbA2gF/P3GABcDWwPNBUIEkAQV/r367v+h/GT/PwHNAsYIVgSQAd3/Fv9z+679sQIC/BP9l/wd/6UCGgY4BgsETQW0/6/8KvjU+JP/VgA8AuABBAMwAaf9EvzP+sn+Af+j/rP+ygHgAnIBaf/y/Fj7HPwUAuUBUwDv/vD+Zf73/R4C2gBgALwBX/9//n38Mvx+/dv+OgFqA70Cff8L/oj8wvtnADIBCgREBOgA1ABM/7T/Of3e/sABGgFvAnAAmP+x/6b+DgLf/y/8df5w/5X/MgLAA54DKAV3AEr83PqK+bX7/P47AB0AxwJhAscBKwCv+5H8zv+q+MsFYfsj/RAIyv3n/i/5dwSQ/zEBrgJS8h790wPF/CACbgE9A4r+tgNbBpHy4PfPACAFQQYF/+X/8ADpA7QExvrv+84BxwAsAykDqP8a/Tb4Wvl7A14BIQA0BnMFWwNIBPH2Q/Ko+gQDNgQeBQ0HNgU7BYj9NPi39Vj8Pv4xASMH5wL7/53+ov+c/OX8YQEOAHz+LP8sAZD+wP4RAvkAqP+SAkcAlv31/8r88/sf/7z9bgDdBK0DaP5h/u79+vtqABIBngC4AD//uv66//P/SwAWAv0BkQELAaz+nv4g/fn9eQAqADf/AQARA0UDNAFs/wj+1f1R/lL/NgIAAaP/HADbARYDDgBa/vz9qf+GAPH+Wv8NAO0BrQEmAL4ANf+J/Xn+jv8rAbQCAAMJAoAA7v4b/gT+i/1k/j8BAgNFA5YBAQDA/mv8QfyQ/tkA3QK3A+ICtQF8/5f9yPwc/VL/UwEXAowB7gHWAGn/1P5D/uP+TgDXAMwBjAFL//n/WABkAHsBwwBu/lj9Nv6F/0kA5AGSABUB6wHL/6X+5/56/0kAywD1/iL+h/4IAB4BTAHaATUB2P/y/q3+zv5E/+H/oAEWAhoBBgDh/8X+4f4dABUADgAmAVIB9QASADL/ZP40/sv/jAFJAv8BUgAm/+n+Qf+M/SH+CQClAPcBzwLOArQB7f7n/cD9af1BAO8BAQIrAU8A6f/d/7X/IP9d/sIAkgKAAuv/jf2n/An+xgF0A84CDAKlALH+bf+G/rf9fwDQAUgC3QHyAJf/d/6t/m0AWwENAMP/zv/u/7kAYwCyAcEB3QBwAGP/1/4E/kj+jQB2AaEBtQHyAAoABwCT/xAAev/T/zgBygBLABYAy/8/AAQAaAClAdgAt/+2AO8BLgHH/yH/Yv4P/0MAngG0AeQATQHzANn/Pv+X/ln+0wBKApkBMwG4ADz/4v7M/04A1wAGAdMAkQAJAKT/hAByAdMADwBs/0H/4P7B/+8A7wAWAX0BLAF5AbwA+/8MAEP/vf5z/zMApwBOAUMBRQGqADUAKwAwAOX/Gf+Y/83/AgApAQkBcgC7/2L/6f+l/0UAcgD5/8QA+gCWACIAr/+4/3j/7f72/4wBgQGAAdYBLgDg/lf+1f7V/+0A6AE2AcsAiQCv/0//a/+L/yMB/gGIAbsA1v95/8j+3f5O/0kAnwEPAnMBBQBh/5b/9f8HAc8A7/8SAHcAXv9e/gf/DgCnAIoBvQGoADYA5P+T/6X/I/8GAMUA2gDGAHYAXQAVAFsAGwC0/9z/IAD8AGIB2ABx/+X+dP9X/1YAqgERAp8BXwDt/4T/zf7g/tH/bQHxAZIBAQErADr/Bf/v/hX/lADAAe4BbwH3ACIAtf/W/1//l/+o/5n/fABfAXoBTAHuABkAf/9k/5X/YwDTAJcA5AASAZwAGACB/6H/nP85/+L/tAB5AbwBcACK/2H/qf8AANoAFgGvAHgADAAjAAUAMADrAKgAwf+O/ysAUAAhAL3/wv+TAIsAIABzAOAA+gAbAXgAxP/K/nz/OgB+/4D/sAC4AcUBdgElADn/B/+S/jP/DAGyAfsBywHXAMT/ff41/nH/VQDuAKIBhwFGAVQAfP+1/8L/AwDx/7L/cAATARsBvwAkAMz/WP9r/6n/qP8KAPcAQAFNADEAZAAMAP3/XADA/0b/ff8qAOgAGAEnAfcA1P8x/8n/HQA+AAAANwB1AIMAYACHAGkAJABUAN7/yv8aALH/s/8ZAPMAzgBVAMQAbgCNAEsAnP+6/97/CQBz/6z/ewA0AdQBOwHY/2P/mP+K/wf/Zv8aAGEBRgLZAf8A6//Q/sL+fP+e/x4AsQBrAeABHQFdAI7/6/5K/w4AzgCQAEsAogClAFcAwf+9/6D/YAAjASoBygB8/yX/C/+K/6kAWwGjAYwBWABX/wX/2P5n/xwARwAvAH8AlQDlAHsA7/+4/6//hv/l/6AAcgA5AOD/ZACmAEoAzv+E//r/WwAkAMj/0f9WAEYABABXALUA+gDdACwAmP9S/1P/ZP/l/6YAGAF9AbsARv/p/k7/nf/9/4cANgEHAXIAJQDP/8D/7/80AIgASQDP/83/PQBAAD4AbQAdAMf/1f9pAJ4A5QCoAOT/xP95/zn/h/9sADMBAQHTAGAAnv9q/2n/a/8oAIsAdQDcAO0AMwBz/1v/nf87AJ8AoAByAEIAGADx/2r/nP9HAFwAigDmAMoA8P84/3D/4v9CALAA4ACxAIsAKACS/xn/RP/n/5gA3ACbAFEA+/+4/7D/lv9YAPUA4QDQAHAA6v9+/0f/T//A/2IA0QBiAFoAXgBDAK7/V//2/1cAnwB6AFAAiAAuAHP/Q/88/5X/hQAGAQcBiAA3AAwAj/9f/2T/tv9qAO8AiQBKAEQA8v/s/+P/n/9b/13/6v+EAKQAuABuAPX/tP/a//L/9v92AEsAGwAxAKr/Sf+y/24AfwA3ABwAKwA5AA4Asf/S/7//yf88AKIAmgBIALX/Vf+q/1AAzgC/ALYATwBv/2b/f/98//X/VQBXAIUAlAA4ADIA3f93/8H/GQBJAG8ANQC//8n/CwA2AIEALQDs/wwAKwAYAKb/jf/l/2EArwByAAkACAARANr/kf+b/woATwBLAB0Av//P/+r/BQBcAKwAYQAHAMD/jv+a/5b/+v9ZAC0AFgB6AJAALQDy/9H/0P/Z/zoAdwDz/5X/kf+l/yAAfwCYAG8AOgD2/33/VP99/xkAoQDOAOUAlgAWAFH/5/47//X/nQDTAPAAhgCq/zn/aP+k/+z/iQCOAGsAcQA0ABQAuv9Z/8X/VQBRAPT/xf8GAOz/EwBzAGgASABLABMAn/+X/8L/5/83AFUAKADr/7D/gv/o/0QAbQBhACAADgDp/9z/zf8UAPb/pP/1/0EAKgAGADYATgBjAB8Avv/G/9D/1f/c/xoAPgAgAE8APgAaACYAJQDW/9H/1/8HACgA4P+0/9L/GwBYAGwAHQDx/+H/IQBqACAA3v/L/9T/3v/2/xIA+v8gAHMAZAA6ADQA7f/2/xYA9//R/wEABQC7/+j/JgALAP//PgAcAO3/7v8zAFkAKQABAAkASQA5APT/v/+h/8j/OgB5AEEAEAAEAOf/9P8aAB8A+//U/+7/EgA8ADgAQACQAHQA5/+Z/43/qv/x/ywAOgANANX/5v8jAEEAPwBcACgAyf/a/xQAHQDp/9z/AQDY//b/FwALAE0AYwAZAOH/nv9//+L/EQAiAGYAfQBoADkAyv90/4D/q//M//P/GABrAKEAhAAyAMz/oP99/3b/zv9SALQAtgBWAMv/df9Y/3b/xv9TAMMAsACFACYA2P+g/4r/kv+6/zwARwBHAEkAFADy/83/zv/s/xcAQgBlAFUALQDv/8T/vP/F/8z/2v8eAF0AgwBOAO//rv+l/5j/sv8gAIEAhABAAAwA4/+p/7P/4f8AAAwAIAAYAOT/5f/0/wIAIAAWABsACAAXAEUABwDi/9//BQABAPz/6P/R/xQARQBNADQAAgDw////4P/A/9D///8yAB4A6f8BACkACwD4/xgARwAxAO3/+//r/+X/7v/R/wAAPQAmAAEALgAwAAoA8//q/+3/yv/N/wsAPwBEABIA3P/Q/+H/HQBHAE0AIgDg/8f/sf/I//j/DwA/AFgARwDk/8j/x/+l/7H/6v8+AHQAegBSAPP/lv+r/9v/1//A/+3/OgA8AFMASQAIANP/1v/s/+3/7f/S//P/MQBAAEkANwABAOf/7P/o/9v/yP/T//z/BAAeADgAQAAzAOr/yP/o/xYAEwDx/wcAFwDv/7z/qv/r/ysAOwA8ADUAHgAeAO//s/+s/87/CgD5/xIAPQAXAA0AFADx/7z/0f8FADwAQwAiADAAHwDg/8r/uf+2/9v/BAAlAFYAegBgAAYAt/+U/7X/BwBIAFAAGQDZ/9j/4//w/yMAUABWABQAsf+v/9H/vv/z/0EAYwBJADEA+v/O/97/4v8BAA4ACwAXABUA8P+6/7j//P9FAFEAQQAhAAkA6f+//77/rf/L/yMAYQB+AE8A///H/5z/kv++/+3/LwB3AI0ATwDT/5D/hf+p/+j/GABUAEoAIgAWANT/pf+6/9z/GwBIAEkALgAQANz/rv++/+b/BQAnADwALgADAMP/xv/Q/9f/9//4////DgA/AEoAFADt/+X/6f/6/wMAEAAXAPb/3f/c//f/CgAYABgAGQD2/9L/5v8CABMAFAAaAAMA3v/c/+f/0//y/xcAPQAyAAkA/v/p//n/8P/V/9f/7v8IAAYACAAvAEEAMwAFAM3/pf+s/+j/IQBKAGMAVwAcAN7/rf+j/8T/+f8SADMARQAaAPr/7P/j/+b/BgAPABAAHQARAAAA+f/1//T/7P/p/wgAHAAKAPr/5//v/woAHwAbABcAFAD3/+T/7v/v//7/FAAtADkAHQD7/+L/2f/i//r/CQAZABMA5//k/+3/AAAcADUANgAEAOr/+P/0/+r/1//c/wgAFgAWACIAIwACAO//6//h/+T/8P8LABcAFQAPAAwAIQApAPv/1P/X/+D/DQA+ADoAFwD3/9v/yv/f/+T/8/8pAFIAUwA1APr/xv+8/8j/+P8cADUAKwAeADAAFADs/9n/vP/J//z/HQAOABUAHQAZAAUA7v/v//P/DQArAC4ADwDw/+r/8/8FAAQAAgD//+3/2v/p/xAANwBGACMAAADl/9//5v/q//3/GAAVAPr/9//2/wUADwD7//z/FAAJAP//CgALAAIA7//W/+D/9/8GABYAIwAaAAYA+//r/93/6//v//H/FQAyAC4AGAAKAO7/0P/N/9H/6v8aAEMAOwASAPr/3v/J/9D/7//8/xgANgArAAwA6P/d/+r/6P/1/xMAHAAOAOz/2//T/+b/DAAeABsAEQAGAOb/4P/1//H/8P8DAAsA8f/m//D/8f8BAA4A/v/7/woABQDz//L/5v/e//b/FQAiACsAHwADANr/zf/f//H/7v/0/xIAIwAvACcADwDn/9j/2f/t/w4ACgARABIA9//k/9v/+/8MABQAIwAHAPH/9//+/+f/6f/+/woAEAAOABcA///l/+X/6//4/wIAAQAHABMACAD9/wEAAQDx/93/1P/d/+L/+P8iADQAKQAjABEA4P/A/8P/9/8ZABoAAQDk/+7//f////f/9/8AAAYAEwAeAA4A+P/w/+H/5//2/wEACQAOABQABAAEAAAA7v/5/wIA7v/m/+j/7P///xsALAAcAAoA9P/d/9b/0P/b/wIAKwAvABkA+v/c/9D/2v/2/wcAHgArABsA+v/b/8L/xf/s/xMAJwAsACAADwD9/9//xv/L/+P//v8nAD0ALAAHAOv/0//N/9//+f8WACsALAAXAPr/6f/k/+L/4f/w/wkAFAAZAB0AEgACAP//9v/c/9n/5/8AABwALAAoABIAAgDu/+L/3//e/+j//f8hACoAIQAXAP//7f/m/+T/5v///yEAKwAOAP3/+//z/+b/5P/7/woAFwAeABoABQDi/9H/3v/v////IwAwACEAAgDq/+f/4P/i//H/BgAZABgAAgDq/97/9P8TABkADwD2/+j/6v/u//r/EAATAAAA+v8BAPn/9v/4//3/BgANAAcAAQD2//n//f/v//H/BAARAAwADAAOAAMA+P/x//X/+P/3//r/CwAaABYAGgANAPD/8P/t/+P/+v8OAA8ADgAIAO//4f/t//f/AgARABIADwAEAPf/9//5//X/9//3//X/7P/3/wsADQALABkAFQD8/+z/4f/h/+r/CwArAC0AFQD7/+f/3//g/+n//f8VACUAHwAOAP3/6//w//D/6//x//n/DQAQAA4A///t/+v/7f/5/wUADAAYAA8A9v/x//X/8P/+/xMADwD///n//P/5////AQDv/+3//P8KABIAFAADAPn/+//1/+v/7f8FAAkAAwD///P//f8GAAUADwAOAAAA9v/z//f//P/7/wUACwANABEABQDu/+D/4P/l//r/FgAjACAACQDz/+v/6f/y/wQADAAGAAEA+//6/wEABAD9//T/8f/w//z/CwAMAA0ADQD//+v/2f/f//X/BgATABkAFwAEAO//4P/e/+r///8RABMACgABAPn/7//v//H/+P8HAAoABgD+//T/8v/4/wAA/f/8//3/AwAJAAoACQD///D/7P/v//L//v8HAA0ACgD///z/+P/3//7/9f/1/wEACAAEAAkAAwD2/+//6v/z//f/+f8DAAoABgACAAoACgAAAPb/7P/u//n/+/8AAAsADwAHAPr/8//v//n////6//n/AQAIAAYAAwD6//b/+v/8//z/BAD//+7/7//4/wEABwAEAAAA+//w/+v/9v/+/wEABgAGAAEA+P/r/+X/7//8/wQABAAGAAIA9f/x//L/7//0/wMACAD/////AgDz/+r/8f/0/wEAEgANAPr/6//r//D/9v8JABgAFAD+/+H/2//h//L/BAAMAAwACQADAPD/6P/r/+3/8v8DAA8AAwDz//L/8//5/wAA9P/v//L/7//w//z/AgD//wQABQD6//H/7v/y//H/9f8FAA4ABgD5/+3/6f/0//v/AgAEAP7/9P/4/wEA/f/8//7/9P/s/+7/9f/2//T//v8HAAsADQD//+z/6f/w////CAAIAAoA///s/+b/6v/5/xAAGAAMAPz/7f/m/+b/7P/5/wQADgATAAkA+//4//H/5v/k//D/+/8LABgAEwAEAO3/3P/e/+3/+/8HAAwACQAIAPz/7v/q/+v/8P/6/wAABAAKAAgA/P/w/+z/7f/2//z//P8AAAEA+//5//f/9f/1//f//v/5//L/+v8CAAgABwD8//P/+P/7//v/+//3//T/8//3//X/+/8DAAEAAQADAPr/8//z//z//f/8//3//f8AAP7/+f/4//n/9v/5////+//1//X/9f/9/wcACAACAPr/8//w/+//+v8GAAUAAAD8//f/7v/u//j//P8BAAoACAD7//X/8//1//X/9P/4//z/AwACAAAA/P/y/+//9P8AAAYAAQD9//r/9//2//X/9//7/wEABQD+//v//P/7//b/8v/3//3/BQALAAYA/P/x/+n/7P/5/wQADQAOAAgA/v/0//D/7v/z//3/BQAPABMACQD7//P/8P/y//j//f8AAAMABgAKAAcAAgD7//P/7v/0//3/BgAPAAwABQABAPb/7P/w//r/AwAIAAkACQACAPj/9P/2//j/+P/6////BQAKAAQA/v/9/wAAAQD6//n/+//1//r////8//7/BwAEAP7/9//x//b//v8DAAYABAD3//L/9f/8/wgADAAKAAIA8//q/+7/9P/6/wUADQAQAAoA///z/+3/7f/y//r/AwALAA0ABAD4//D/7P/w//j/AAAEAAcAAQD4//L/7//z//X//P8CAP7/+P/8//3/9f/0//X/+v/7/wEAAQDy/+//8v/x//r/AQACAAIAAwD9//L/7f/u//X/+v/7//7/AQACAPv/8v/w//f//P/6//r//P/7//f/9v/z//T//P8AAP///v/5//j/9P/w//b/+f/5//n/+v/+//z/+v/6//j/9f/4//v/+f/4//j/9//3//r/+v/4//b/8v/0//n//v/+//j/9P/x//H/9/8AAP//+f/1//T/8f/w//T/+P////7/+f/5//X/8P/v//H/8//0//v//P/8//z/+f/y//L/9f/5//r/9//0//X/9f/0//b/9//4//n//P/9//b/8P/v//H/9//5//3/+//6//z/+P/z//H/7v/z//n/+//8//z/+v/z//D/8P/w/+//+P/9//z/+f/4//b/9f/3//f/+P/z//H/9f/2//X/9//6//n/+P/4//L/7//w//D/8v/1//z//v8AAPn/8P/t/+z/8P/4//7//v/4//L/8f/y//P/8//1//f/+f/7//j/8v/y//X/9//7//v/+v/4//j/9f/s/+3/8//7/wIAAwD///v/8f/o/+r/8P/6/wUACQAFAPv/8v/t/+7/8v/6/wAAAQD8//b/+P/5//n/+v/6//b/8v/w//X///8EAAMA/f/6//j/8//0//n/+//+/////P/5//r/+P/2//j/+//9//z/+//4//f/+P/+/wIAAwABAP3/+//4//f/9f/4//7/AgABAP7//v////7/+f/5//7////8//3///8AAAMAAgD+//r/+P/5//r///8DAAUABAABAAAA+//5//v/+P/8/wAABgAHAAYAAAD4//b/+//+/wEAAQADAAMAAAD7//j/+f/8/wAAAQAFAAUAAQD///7//f/6//r///8EAAQABAAAAP3//v/8//r//v8DAAcABgADAP3/9//5//3/AwAHAAYABAABAPz/+v/8//7/AgAFAAoACQADAP7/9//3//7/BQAGAAgABwAAAP3/+v/9/wMABwAIAAcABQACAAEAAAD+//7/AQD//wIABQAEAAMAAwABAP//AQABAAQACgAKAAYAAgD+//3///8BAAMABQAEAAQABAACAAQABAACAP////8DAAYABQABAAAA///+/wEAAwAJAAwABwAAAPz/+v/+/wMABgAJAAkACAACAP7//f/7//7/BAAGAAUABgAEAAQAAQD8//z///8BAAYACwAHAAUAAgD+//3/AgAHAAYABwAHAAMAAQAAAP////8CAAYABwAEAAIAAAACAAMAAwAIAAwABQD///z/+//7/wIABgAHAAgABgACAP3//P///wMABAAEAAQABQAGAAIA/v/+/wAAAwAEAAYAAgD//wEAAgADAAEA//8AAAAAAgADAAIABAAGAAQAAQD+//7/AAAAAAIAAgADAAIABAAHAAUAAAAAAP3//v8BAAQABwAJAAYA///9//z/+//+/wMACAAIAAUAAQD9//v//v8BAAEAAgAGAAYAAwACAAEAAgADAAIAAQABAP7//v8BAAMAAwAEAAEAAgACAAAA//8AAAIAAQACAAIAAQACAAEA/f/8//3/AAAEAAQAAwAAAP//AAAAAAEAAwAEAAIA//8BAAEAAgACAAUAAwAAAP///v8BAAUACAAGAAQAAQD+//3/AAABAAUACgAHAAQA/v/8//v///8DAAYACgAJAAMAAAAAAP3//v8AAAMABgAEAAUAAgABAAIAAgAAAP7//v8AAAIABwAIAAcABAABAAEA/v/9/wAAAwAFAAgABgAEAAQAAAAAAP//AQADAAYABwAFAAQABAADAAEAAAAAAAMABQAFAAYABwAEAAIAAAABAAIABQAGAAYABQAEAAMAAgADAAMABQAHAAcABgAFAAAAAAACAAUABgAIAAcABwAHAAYABQADAAIAAgAEAAQACAAKAAoABgADAAMAAgAEAAcABwAJAAkACQAFAAUABQAHAAgABgAHAAYABwAIAAoACQAGAAcACAAIAAYABQAEAAcACQAKAAwACwAJAAYABQAFAAcACwANAAwACwAHAAQABQAHAAsADAANAAwACwAIAAYABQAGAAkADAAMAAoACQAIAAkACgALAAsADAAKAAkACgAHAAcACgALAA0ACwALAAsACwALAAoACAAJAAsADQANAA8ADwAMAAsACwAKAAoADAALAAwACwANAA8ADQAMAAsACgALAAsAEAARAA8ADQALAAoADAAPAA8AEQAPAAwACgAMABAAEQAQABAADwAOAA0ACgAKAA0AEAATABUAFAAQAA0ADAAJAAoADQARABEAEwAUABEADgAMAAsADAARABMAFQAUABAADQAMAA0ADQARABMAEgASABAAEQARAA8AEAAOAA4AEAAQABEAFQAVABUAEQANAAsADgARABMAFAAUABMAEQAQABAAEAARABEAEgARABEAEQATABMAEwAVABQAEwASABIAEgATABMAFQAXABUAEwARABEAEQAQABEAFAAZABkAFwAUABAADgAQABEAFAAXABcAFwAXABQAEgATABIAEQASABQAFQAYABgAFgAUABEAEwASABQAFgAYABkAFwAVABMAFQAVABQAFAAUABQAFAAWABcAGAAYABYAFAAUABIAFAAVABgAGQAXABYAFAAUABQAFgAXABgAFgAXABcAFwAWABcAFgAWABkAGAAYABcAFQAWABUAFgAYABcAFgAVABUAFQAWABkAGQAZABkAGAAVABYAFgAXABkAGQAYABcAGAAWABYAFwAWABcAFwAZABgAFwAWABUAFgAXABYAFQAXABcAGAAYABgAGQAaABgAFgAXABUAFgAYABkAGQAZABoAGgAbABgAFwAYABcAFwAYABsAGwAaABsAGQAXABcAFgAXABgAGgAcABsAGQAXABcAFgAYABgAGgAbABkAGQAZABgAFwAWABUAFQAYABkAGwAcABoAGQAXABYAFwAaABoAGgAaABsAGgAXABcAFwAYABoAGwAbABkAGAAYABUAFgAXABcAGwAaABkAGQAXABUAFgAZABsAGwAaABcAFwAXABcAGAAZABoAGgAaABkAGAAZABcAGAAYABoAGgAaABwAGwAaABYAFwAYABkAGQAbABoAGwAbABkAGAAZABoAGAAZABkAGQAcABwAGwAZABgAGAAYABoAGgAaABwAGwAbABoAGQAZABgAGAAZABoAGQAZABsAGgAZABgAGAAYABkAGgAZABkAGQAZABkAGQAZABkAGgAZABgAFgAWABYAFwAYABgAGgAaABcAFwAVABUAFgAXABkAGgAXABcAFQAUABUAFgAWABcAFwAXABcAFwAWABYAFAAWABcAGAAXABcAGAAXABcAFQAWABgAGAAYABgAGAAXABcAGAAWABUAFQAXABcAFwAXABgAGAAWABUAFgAXABYAFwAZABkAFwAWABUAEwAWABgAGQAaABkAFgAWABQAFQAWABYAFwAXABgAGAAXABUAFQAWABYAFwAWABYAFwAYABYAFwAXABcAFgAVABYAFQAVABYAFgAXABgAGAAWABYAFQAVABYAFgAWABgAFwAXABcAFwAVABQAFQAVABYAFQAVABYAFgAVABQAFAAUABQAFQAWABcAFgAVABQAEgAUABUAFgAXABYAFgAWABUAFQAUABQAFAATABQAFQAVABUAFQAVABUAFgAUABUAFQAUABYAFgAVABQAFQAUABQAFAAUABYAFgAWABUAFAAUABMAFAAUABUAFgAWABUAFQAUABQAFAAUABQAEwAVABYAFQAVABUAFAAUABEAEwAUABYAFgAVABUAFAAUABMAFAAVABQAFAAUABUAFQAUABUAFAATABQAEwAUABUAFgAVABUAFAASABIAEwAUABUAFAAVABMAEgASABIAEwAUABUAFAAVABUAFAASABIAEgATABQAFAAUABUAEwASABIAFAAUABIAFAATABMAFAAUABMAFAAUABMAEwARABIAEwATABMAEwATABIAEgASABQAEwASABEAEgASABIAEgATABMAEgAUABMAEgARABMAEgARABEAEgATABMAEwASABIAEQAQABEAEAATABQAEwATABEAEAAQABAAEQATABQAEwATABIAEAARABEAEAARABIAEQASABIAEQARABAAEQAQABAAEQARABIAEgAQABAAEQARABAAEAAQABEAEQARABAADwAQAA8ADwARABAAEAARABEAEQAQAA8AEAASABEAEQAQABAADwAQABEAEQARABIAEQAQABEAEAAPAA8AEAAQABEAEgASABAADwAPAA4ADQAQABEAEQARABEAEAAOAA4ADgAPABAAEQAQABAAEAAPAA4ADgAOAA8ADwAQABAADgAPAA4ADgAPAA8ADgAOAA8ADwAOAA8ADwAQAA8ADQAOAAwADQAOAA8ADwAPAA8ADwAQAA4ADgAOAA4ADgAPAA8ADwAOAA4ADgANAA0ADQAMAA0ADgAQAA8ADwANAA0ADQANAAwADwAQAA4ADgAOAA0ADQAMAAsADAAMAA0ADgAOAA0ADgANAAwADQANAA0ADQAOAA4ADgAMAAwADAANAA0ADQANAA0ADQANAAwACwAMAAsADQANAAwADAANAAsACwANAAwADAAMAAsADAALAAsACwALAAsACwAMAAwACwALAAoACgAKAAwACwALAAwACwAKAAkACQAKAAsACwALAAsACwALAAoACgAKAAsACgAKAAkACQALAAsACwAKAAkACQAJAAsACgAKAAsACwAKAAkACQAJAAkACAAKAAoACQAJAAkACQAIAAgACQAJAAkACgAJAAkACQAJAAkACQAJAAkACgAJAAkABwAIAAkACAAIAAgACgAKAAgACQAJAAgACAAHAAkACgAIAAkABwAHAAgACQAJAAgACAAHAAcACAAJAAkACQAKAAkACAAHAAcACAAIAAkACAAIAAoACAAIAAkACQAIAAkACQAHAAgACQAJAAkACAAHAAgACAAHAAgACgAJAAgACAAIAAgACAAIAAgACAAJAAoACQAKAAkACAAIAAgACQAJAAkACAAIAAkACAAIAAgACAAJAAkACQAJAAgACAAJAAgACQAJAAkACAAHAAcACAAIAAkACAAIAAoACQAHAAgABwAIAAkABwAJAAkACQAIAAcACAAHAAcACAAIAAgABwAHAAkACAAHAAcACAAHAAYACAAHAAcABwAHAAcABgAHAAgACAAIAAcABwAIAAcACAAHAAcABgAGAAcACAAHAAcACAAIAAcABwAHAAcABwAHAAgACAAHAAcABwAGAAcABgAGAAgABwAHAAcABgAGAAUABwAGAAcACAAIAAYABgAFAAYABwAGAAYABgAGAAcABgAGAAYABgAHAAQABgAGAAcABgAGAAYABgAHAAYABgAGAAUABQAGAAcABwAFAAYABQAFAAYABQAFAAYABgAGAAYABQAEAAUABQAFAAUABAAFAAQABAAEAAUABQAFAAYABAAFAAUABQAFAAQABAAFAAYABAAFAAUAAwAEAAQABQAGAAUABgAFAAQABQAEAAQABQAFAAUABAADAAMABAAEAAQABAAEAAQABAADAAQAAwACAAIAAwADAAMAAwAEAAMAAgAEAAQAAwACAAMAAwADAAMAAgADAAIAAgACAAMAAwADAAMAAgADAAMAAwADAAIAAgACAAIAAgADAAMAAwADAAMAAQACAAIAAQACAAIAAQACAAIAAgACAAAAAgABAAEAAgACAAMAAgABAAAAAQACAAIAAQABAAEAAAABAAAAAAACAAEAAQABAAAAAQAAAAEAAQABAAEAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAEAAAABAAEAAQAAAP//AAAAAAAA//8BAAAAAAD///////8AAAAAAAAAAAAAAAD//////////wAAAAD/////AAAAAAAAAAD///////8AAAEAAAAAAP7///////////8AAAAAAAD/////AAAAAAAA//8AAP///v8AAAAAAAAAAAAAAAAAAP//AAAAAAAA//8AAAAAAAAAAAAAAAAAAAAAAQAAAP//AAABAAEAAAAAAAAAAAABAAAAAQACAAAAAQABAAAAAQAAAAAAAAAAAAAAAQACAAEAAQABAAEAAQADAAEAAQACAAIAAQABAAEAAQABAAIAAgACAAEAAQACAAAAAQACAAEAAwABAAEAAwACAAEAAQACAAIAAgACAAIAAwACAAIAAgACAAIAAwADAAMAAgADAAIAAwACAAMAAwACAAQAAwADAAIAAgADAAMAAwAEAAMAAwAEAAMAAwAEAAQABAADAAMAAwAEAAQABAAEAAQABAAEAAUABAADAAUABAAEAAQABAAEAAUABAAFAAUABAAFAAUABAAEAAQABQAFAAUABQAEAAQABQAFAAUABQAFAAUABgAFAAUABQAFAAUABQAFAAUABgAGAAUABQAFAAUABQAEAAUABgAFAAUABQAFAAUABgAFAAUABQAFAAUABQAGAAYABQAGAAYABgAGAAYABgAGAAcABQAGAAYABgAGAAYABwAGAAcABwAGAAYABwAHAAcABgAGAAcABgAGAAYABwAHAAcABwAGAAYABwAHAAcABgAHAAcABwAHAAcABgAGAAYABwAHAAcABwAHAAcABwAHAAcABwAHAAgACAAHAAcABwAIAAcABwAIAAcABwAGAAcABwAHAAgABwAHAAgACAAHAAcABwAHAAgABwAIAAgACAAHAAcABwAHAAcABwAHAAcABwAGAAgABwAIAAcABwAGAAYABwAHAAcABwAHAAcABgAHAAcABwAIAAcACAAHAAcABwAHAAcABwAHAAcACAAHAAcACAAIAAcACAAHAAcABwAHAAgACQAHAAcACAAHAAcABgAGAAgABwAHAAcABwAHAAYABwAHAAcACAAIAAcABwAHAAcABwAHAAcABgAHAAcABwAHAAcABwAHAAUABgAGAAcABgAGAAcABwAHAAYABgAHAAYABgAHAAcABwAGAAYABgAGAAcABgAGAAcABwAGAAcABgAFAAYABgAGAAYABQAGAAYABQAGAAYABgAGAAYABgAFAAYABgAFAAUABgAGAAYABQAGAAYABQAFAAYABgAGAAUABgAGAAUABgAGAAUABgAGAAYABgAFAAUABgAGAAYABgAGAAUABgAFAAYABgAFAAUABQAGAAYABQAGAAUABgAGAAYABgAFAAYABgAGAAUABgAGAAUABgAFAAUABgAGAAUABQAGAAYABgAGAAYABgAGAAYABgAGAAYABgAGAAYABQAGAAYABQAGAAYABQAGAAYABgAFAAUABgAGAAUABgAGAAYABgAFAAUABgAGAAYABgAGAAUABQAGAAYABQAGAAYABgAGAAYABgAFAAYABgAGAAYABgAGAAYABgAGAAYABgAGAAYABwAGAAcABwAGAAcABgAGAAYABgAGAAYABgAHAAcABgAGAAYABgAGAAcABgAGAAYABwAGAAYABgAGAAcABwAGAAYABwAGAAcABwAGAAcABgAHAAcABwAHAAYABwAHAAcABwAHAAcABwAGAAcABwAHAAcABwAHAAcABgAHAAcABwAHAAcABwAIAAYABwAHAAcABwAHAAgABwAHAAcABwAHAAcABwAHAAYABwAIAAcABwAHAAcACAAHAAcABwAIAAcABwAHAAcACAAHAAcABwAHAAcABwAHAAcABwAIAAcABwAIAAcABwAIAAcACAAHAAcABwAHAAcACAAHAAcABwAHAAcABwAHAAcACAAHAAcABwAHAAcABwAHAAcABwAHAAcABwAHAAcABwAHAAcABwAHAAcABwAHAAcABwAHAAcABwAHAAgABwAHAAcABwAHAAcABwAIAAcABwAHAAcABwAHAAcABwAHAAcABwAHAAcABwAHAAcABwAHAAcABwAHAAcABwAHAAcABwAHAAcABgAHAAcABwAHAAcABgAGAAYABwAGAAYABwAGAAYABgAGAAYABwAGAAYABgAGAAYABgAGAAYABgAGAAUABgAGAAUABgAGAAUABgAFAAYABgAFAAYABgAGAAYABgAGAAYABQAGAAYABgAGAAYABQAGAAYABQAGAAUABQAGAAYABQAFAAYABgAFAAUABgAGAAYABgAFAAUABgAFAAYABQAFAAUABQAFAAUABQAFAAUABQAFAAUABQAFAAUABAAFAAUABAAFAAUABQAFAAQABQAFAAUABQAFAAUABQAFAAUABQAFAAUABQAFAAUABQAFAAUABQAFAAUABAAEAAQABQAEAAUABAAEAAUABQAEAAUABQAFAAUABQAFAAUABQAFAAUABQAEAAUABQAFAAUABAAEAAUABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAADAAQABAAEAAQABAAEAAQABAAEAAMABAAEAAQABAAEAAMABAADAAMABAAEAAMABAAEAAQABAAEAAMABAAEAAMAAwADAAQAAwADAAQAAwAEAAMAAwAEAAMAAwADAAMAAwADAAMAAwADAAQAAwADAAMAAwADAAMABAADAAMAAwADAAMAAwADAAMAAwADAAMAAwAEAAQAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMABAAEAAMABAADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAIAAwADAAIAAwADAAIAAwACAAMAAwADAAIAAwACAAIAAgACAAIAAgACAAIAAgACAAIAAgACAAIAAgACAAIAAgACAAIAAgACAAIAAgACAAIAAgACAAIAAgACAAIAAgACAAIAAgACAAIAAgACAAIAAgACAAIAAgACAAIAAgACAAIAAgACAAIAAgACAAIAAgACAAIAAgACAAIAAgACAAIAAgACAAIAAgACAAIAAgACAAIAAgACAAIAAgACAAIAAgACAAIAAgACAAIAAgACAAIAAgACAAIAAgACAAIAAgACAAIAAgACAAIAAgACAAIAAgACAAIAAgACAAIAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAQABAAEAAgABAAEAAgABAAIAAQACAAEAAgABAAIAAQACAAEAAgABAAIAAgACAAEAAgABAAIAAQACAAEAAgABAAIAAQACAAEAAgABAAEAAQABAAEAAQABAAEAAQABAAEAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD//wAAAAD//wAA//8AAP//AAD/////AAD//wAA//8AAP//AAD//wAAAAAAAAAAAAAAAAAAAAD//wAA//8AAP//AAD//wAA//8AAP////8AAP//AAD//wAAAAD//wAAAAAAAAAAAAD//wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAAAAQAAAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEAAAABAAAAAQAAAAEA';
let awakeningSfxEnabled = true;
function playAwakeningSnap() {
 if(!awakeningSfxEnabled || !awakeningSnapData || typeof Audio==='undefined')return null;
 try{const a=new Audio(awakeningSnapData);a.volume=.65;a.play()?.catch(()=>{});return a;}catch(_){return null;}
}
function playNextAwakeningPresentation() {
 const p=awakeningPresentationQueue.shift();
 if(!p){awakeningPresentationActive=false;return;}
 awakeningPresentationActive=true;
 const reduced=typeof window.matchMedia==='function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
 const dialog=document.createElement('dialog');
 dialog.className='awakening-cinematic aw-dialog';
 dialog.setAttribute('aria-label',p.name+' 각성 연출');
 dialog.innerHTML=buildAwakeningScene(p,'aw'+(++awakeningInstance),reduced)+'<button class="aw-skip" type="button">SKIP</button>';
 const focused=document.activeElement;
 let finished=false,endTimer=null,snapTimer=null,snap=null,kresnik=null,kresnikFrame=0;
 const finish=()=>{
  if(finished)return;finished=true;
  window.clearTimeout(endTimer);window.clearTimeout(snapTimer);
  if(snap){snap.pause();snap=null;}
  if(kresnik){window.cancelAnimationFrame(kresnikFrame);kresnik.dispose();kresnik=null;}
  if(dialog.open)dialog.close();
  dialog.remove();awakeningPresentationActive=false;
  if(awakeningPresentationQueue.length)playNextAwakeningPresentation();
  else if(focused?.isConnected)focused.focus({preventScroll:true});
 };
 dialog.querySelector('.aw-skip').addEventListener('click',finish);
 dialog.addEventListener('cancel',e=>{e.preventDefault();finish();});
 dialog.addEventListener('close',finish);
 try{
  document.body.append(dialog);
  dialog.showModal();
  dialog.querySelector('.aw-skip').focus({preventScroll:true});
  if((hasApprovedAwakening(p)||p.key==='kresnik'||awDirectKeys.has(p.key))&&typeof window.requestAnimationFrame==='function'&&(!reduced||hasApprovedAwakening(p))){
   kresnik=attachAwakeningCanvas(dialog,p);
   if(kresnik&&reduced){kresnik.render(p.duration);}
   else if(kresnik){
    const start=performance.now(),limit=p.duration;let lastDraw=-100;
    const step=now=>{if(finished||!kresnik)return;const elapsed=now-start;
     if(elapsed-lastDraw>=1000/30||elapsed>=limit){kresnik.render(elapsed);lastDraw=elapsed;}
     if(elapsed<limit)kresnikFrame=window.requestAnimationFrame(step);
    };
    kresnikFrame=window.requestAnimationFrame(step);
   }
  }
  if(p.snapAt&&!reduced&&awakeningSnapData)snapTimer=window.setTimeout(()=>{snap=playAwakeningSnap();},p.snapAt);
  endTimer=window.setTimeout(finish,reduced?1800:p.duration);
 }catch(e){console.warn('Awakening presentation:',e);finish();}
}

function applyCharacterAcquisitionEffects(character) {
    queueAwakeningPresentation(character.id);
    const definition = characterCatalog.find(entry => entry.id === character.id);
    const effects = definition?.onAcquire;
    if (!effects) return [];

    const changes = [];
    if (effects.causality) {
        changeCausality(effects.causality);
        changes.push({ label: '인과율', amount: effects.causality, unit: '%' });
    }
    if (effects.collapse) {
        changeCollapse(effects.collapse);
        changes.push({ label: '붕괴율', amount: effects.collapse, unit: '%' });
    }
    return changes;
}

function applyCharacterTurnPassives() {
    applyTeamupTurnEffects();
    if (hasArchiveReward(40)) {
        changeResource('funds', 10);
        changeResource('eternium', 10);
    }
    game.characters.forEach(character => {
        const acquiredTurn = character.acquiredTurn ?? 1;
        if (acquiredTurn >= game.turn) return;

        if (isAwakeningForm(character.id) && getBondLevel(character.id) >= 5) {
            changeResource('funds', 5);
            changeResource('eternium', 5);
        }
        const passives = characterCatalog.find(entry => entry.id === character.id)?.passives;
        if (!passives) return;
        const passiveResources = [
            ['fundsPerTurn', 'funds'],
            ['eterniumPerTurn', 'eternium'],
            ['informationPerTurn', 'information']
        ];
        const upkeep = passiveResources.filter(([key]) => passives[key] < 0);
        if (upkeep.some(([key, resource]) => game.resources[resource] < Math.abs(passives[key]))) {
            return;
        }

        for (const [key, resource] of passiveResources) {
            if (passives[key]) changeResource(resource, passives[key]);
        }
    });
}

function applyActiveEventEffects() {
    game.activeEventEffects ||= [];
    game.activeEventEffects.forEach(effect => {
        if (effect.delayTurns > 0) {
            effect.delayTurns -= 1;
            if (effect.delayTurns > 0) return;
        }
        (effect.effects || []).forEach(change => {
            if (change.resource === 'collapse') changeCollapse(change.amount, { event: true });
            else if (change.resource === 'causality') changeCausality(change.amount);
            else changeResource(change.resource, change.amount);
        });
        effect.turnsRemaining -= 1;
    });
    game.activeEventEffects = game.activeEventEffects.filter(effect => effect.turnsRemaining > 0);
}


// ========================================
// UI 업데이트
// ========================================

function renderSituationReport() {
    const reportContent = document.getElementById('situation-report');
    if (!reportContent) return;

    const hadOverflow = Boolean(reportContent.querySelector('[data-situation-overflow]'));
    const previousScroll = reportContent.scrollTop;
    const currentReport = game.replacerThreat
        ? {
            tag: 'PRIORITY ALERT',
            danger: true,
            title: '리플레이서 신디케이트',
            text: '세계선에 위협을 가하는 조직이 감지되었습니다.<br>방치 시에 세계선 붕괴 확률 99.38%.<br>대응 최우선 단계로 설정합니다.<br>가능한 한 빠른 시일 내에 위협 요인의 해결을 권고합니다.'
        }
        : {
            tag: 'SYSTEM NOTICE',
            danger: false,
            title: '관리국 시스템 가동',
            text: '관리자 권한 확인이 완료되었습니다.<br>현재 관리국은 초기 운영 단계에 진입했습니다.<br>확보된 자원을 바탕으로 조직을 정비하고 앞으로 발생할 사건에 대비하십시오.'
        };
    const reports = [currentReport];

    if (game.overflow) {
        reports.push({
            tag: 'OVERFLOW ALERT',
            danger: true,
            title: '세계선 안정화 오버플로우',
            text: '대응 한계를 초과했습니다.<br>세계선의 붕괴 위험도가 증가해 비상 체계로 전환되었습니다.<br>후속 대응이 필요합니다.<br>현장의 검토 및 보호의 준비가 필요합니다.',
            overflow: true
        });
    }

    if (game.episode >= 2) {
        reports.push({
            tag: 'EPISODE 02',
            danger: false,
            title: '에피소드 1 클리어',
            text: '리플레이서 신디케이트 전면전이 종료되었습니다.<br>'
                + (game.overflow ? `오버플로우 발동 · 진입 후 ${game.episodeTwoTurns}턴 경과`
                    : `2부 진입 후 ${game.episodeTwoTurns || 0}턴 경과 · 오버플로우까지 ${Math.max(0, EPISODE_TWO_OVERFLOW_TURNS - (game.episodeTwoTurns || 0))}턴`),
            settlement: true
        });
    }
    reportContent.classList.toggle('stacked', reports.length > 1);
    reportContent.innerHTML = reports.map(report => `
        <article class="report-entry" ${report.overflow ? 'data-situation-overflow' : ''}>
            <div class="report-tag${report.danger ? ' danger' : ''}">${escapeHTML(report.tag)}</div>
            <h3 class="report-title">${escapeHTML(report.title)}</h3>
            <p class="report-text">${report.text}</p>
            ${report.settlement ? '<button type="button" class="secondary-button" data-settle-run>회차 종료 및 정산</button>' : ''}
        </article>
    `).join('');

    if (hadOverflow) reportContent.scrollTop = previousScroll;
}

function updateUI() {
    const episodeElement = document.getElementById('episode');
    const turnElement = document.getElementById('turn');

    if (episodeElement) {
        episodeElement.textContent = game.episode;
    }

    if (turnElement) {
        turnElement.textContent = game.turn;
    }

    renderSituationReport();

    const causalityValue = document.getElementById('causality-value');
    const causalityBar = document.getElementById('causality-bar');

    if (causalityValue) {
        causalityValue.textContent = game.resources.causality;
    }

    if (causalityBar) {
        causalityBar.style.width = `${game.resources.causality}%`;
    }

    const collapseValue = document.getElementById('collapse-value');
    const collapseBar = document.getElementById('collapse-bar');

    if (collapseValue) {
        collapseValue.textContent = game.resources.collapse;
    }

    if (collapseBar) {
        collapseBar.style.width = `${game.resources.collapse}%`;
    }

    for (const [key, maxValue] of Object.entries(game.maxResources)) {
        const value = game.resources[key];
        const percentage = (value / maxValue) * 100;

        const bar = document.getElementById(`${key}-bar`);
        const valueElement = document.getElementById(`${key}-value`);

        if (bar) {
            bar.style.width = `${percentage}%`;
        }

        if (valueElement) {
            valueElement.textContent = `${value} / ${maxValue}`;
        }
    }
    if (currentPage === 'information') renderInformation();
}


// 턴이 진행될 때마다 현재 연구를 자동으로 한 턴 진행합니다.
function advanceGameTurn({ progressResearch = true } = {}) {
    if (blockForUnresolvedFixedEvent()) return null;

    return batchConfirmedEvents(() => {
        const completedTurn = game.turn;
        const sidequestChanges = advanceAutomaticSidequests();
        game.turn += 1;
        if (sidequestChanges.length) showActionToast('서브 퀘스트 진행', sidequestChanges);
        expireActiveOperations();

        if (completedTurn % 3 === 0) {
            changeCollapse(1);
        }

        applyCharacterTurnPassives();
        const sidequestTurnChanges = applySidequestTurnEffects();
        if (sidequestTurnChanges.length) showActionToast('서브 퀘스트 매 턴 보상', sidequestTurnChanges);
        applyActiveEventEffects();

        let episodeTwoOverflowTriggered = false;
        if (game.episode === 2) {
            game.episodeTwoTurns = (game.episodeTwoTurns || 0) + 1;
            if (!game.overflow && game.episodeTwoTurns >= EPISODE_TWO_OVERFLOW_TURNS) {
                game.overflow = true;
                episodeTwoOverflowTriggered = true;
            }
        } else if (game.episode === 1 && completedTurn >= getOverflowTurn()) {
            game.overflow = true;
        }

        let completedTechnologyLevel = null;
        const research = game.technology.research;

        if (progressResearch && research) {
            research.progressTurns += 1;

            if (research.progressTurns >= 3) {
                completedTechnologyLevel = research.targetLevel;
                game.technology.level = research.targetLevel;
                game.technology.research = null;
            }
        }

        updateUI();

        if (currentPage === 'sortie') {
            const openSidequest = document.querySelector('#page-view [data-sidequest-detail]');
            if (openSidequest) renderSidequestDetail(openSidequest.dataset.sidequestDetail);
        }
        if (currentPage === 'technology') {
            renderTechnology();
        }
        if (currentPage === 'characters') {
            renderCharacters();
        }
        if (currentPage === 'organization') {
            renderOrganization();
        }
        if (currentPage === 'operations') {
            renderOperations();
        }

        const confirmedEvent = confirmedEventDefinitions.find(event => {
            if (game.confirmedEvents.includes(event.id)) return false;
            if (event.id === 'episode-2-overflow') return episodeTwoOverflowTriggered;
            return game.episode === 1
                && (event.id === 'episode-1-overflow' ? getOverflowTurn() : event.afterTurn) === completedTurn;
        });

        const randomEvent = drawTurnEvent(completedTurn);
        if (randomEvent) {
            confirmedEventDefinitions.push(randomEvent);
            queueConfirmedEvent(randomEvent);
        }

        if (confirmedEvent) {
            queueConfirmedEvent(confirmedEvent);
        }

        return completedTechnologyLevel;
    });
}


function queueConfirmedEvent(event) {
    if (!event
        || game.confirmedEvents.includes(event.id)
        || game.pendingConfirmedEvents.includes(event.id)
        || game.activeConfirmedEventId === event.id) {
        return;
    }

    if (event.fixed && !game.operationRecords.some(record => record.fixedEvent && record.eventId === event.id)) {
        game.operationRecords.unshift({
            id: `fixed-event-${event.id}`,
            fixedEvent: true,
            eventId: event.id,
            unresolved: true,
            unread: true,
            name: event.title,
            result: '미해결',
            description: '하이브컨트롤 고정 이벤트 · 해결 전까지 턴 행동이 제한됩니다.',
            episode: game.episode,
            turn: game.turn
        });
        updateOperationsNotification();
    }

    game.pendingConfirmedEvents.push(event.id);

    if (confirmedEventBatchDepth === 0) {
        showNextConfirmedEvent();
    }
}


function showNextConfirmedEvent() {
    if (!runActive || game.raidEnding || game.activeConfirmedEventId !== null || confirmedEventBatchDepth > 0) return;

    game.pendingConfirmedEvents.sort((firstId, secondId) => {
        const firstEvent = confirmedEventDefinitions.find(event => event.id === firstId);
        const secondEvent = confirmedEventDefinitions.find(event => event.id === secondId);
        const battleSeriesPriority = event => {
            if (event?.gameOver) return -2;
            if (event?.id === 'replacer-syndicate-war-queen' || event?.id === 'replacer-syndicate-war-king') return -1;
            if (['episode-2-arcadena-war-second', 'episode-2-arcadena-war-third',
                'episode-2-arcadena-war-final'].includes(event?.id)) return -1;
            return confirmedEventPriority[event?.type] ?? Number.MAX_SAFE_INTEGER;
        };
        const firstPriority = battleSeriesPriority(firstEvent);
        const secondPriority = battleSeriesPriority(secondEvent);
        return firstPriority - secondPriority;
    });

    const nextEventId = game.pendingConfirmedEvents.shift();
    if (!nextEventId) return;

    const nextEvent = confirmedEventDefinitions.find(event => event.id === nextEventId);
    if (!nextEvent) return;

    game.activeConfirmedEventId = nextEvent.id;
    showConfirmedEvent(nextEvent);
}


let raidWarningPromise = null;

// Alert sounds are independent of combat and never delay a scene transition.
let activeAlertSound = null;
function playAlertSound(kind) {
    const files = { warning: 'audio/warning.wav', emergency: 'audio/emergency.wav' };
    if (!files[kind] || typeof Audio === 'undefined') return;
    if (activeAlertSound) {
        activeAlertSound.pause();
        activeAlertSound = null;
    }
    const sound = new Audio(files[kind]);
    sound.volume = kind === 'emergency' ? 0.55 : 0.45;
    activeAlertSound = sound;
    sound.addEventListener('ended', () => {
        if (activeAlertSound === sound) activeAlertSound = null;
    }, { once: true });
    const playback = sound.play();
    if (playback?.catch) playback.catch(() => {
        if (activeAlertSound === sound) activeAlertSound = null;
    });
}

function playQliphothSequence({ clear = false } = {}) {
    if (raidWarningPromise) return raidWarningPromise;
    const overlay = document.getElementById('raid-warning-overlay');
    const app = document.querySelector('.app');
    if (!overlay || !app) return Promise.resolve();

    const scenes = document.createElement('div');
    scenes.className = 'qliphoth-scenes';
    scenes.innerHTML = `
        <section class="qliphoth-scene qliphoth-report">
            <small>HIVE CONTROL — CRITICAL REPORT</small>
            <h2>세계 간 경계 소실 확인</h2>
            <p>외부 차원과의 연결을 감지했습니다.</p>
        </section>
        <section class="qliphoth-scene qliphoth-announcement">
            <div class="qliphoth-rule" aria-hidden="true">◆</div>
            <h2>QLIPHOTH GAME</h2>
            <p>COMMENCE</p>
            <div class="qliphoth-rule qliphoth-rule-bottom" aria-hidden="true"></div>
        </section>
        <section class="qliphoth-scene qliphoth-operation">
            <small>클리포트 게임</small>
            <h2>구원기사단 전면전</h2>
            <p>아르카데나 제국</p>
        </section>
        <section class="qliphoth-scene qliphoth-cut-scene" aria-label="클리포트 게임 종결">
            <div class="qliphoth-cut-copy" aria-hidden="true">
                <div class="qliphoth-cut-upper">QLIPHOTH GAME</div>
                <div class="qliphoth-cut-lower">QLIPHOTH GAME</div>
                <p>클리포트 게임</p>
            </div>
            <i class="qliphoth-slash qliphoth-slash-long" aria-hidden="true"></i>
            <i class="qliphoth-slash qliphoth-slash-short" aria-hidden="true"></i>
        </section>
        <section class="qliphoth-scene qliphoth-complete">
            <small>HIVE CONTROL</small>
            <h2>OPERATION COMPLETE</h2>
            <p>클리포트 게임 종결</p>
            <div>EPISODE 02 — CLEAR</div>
        </section>`;
    const inertStates = [...document.body.children].filter(el => el !== overlay).map(el => [el, el.inert]);
    const previousAriaHidden = app.getAttribute('aria-hidden');
    const previousOverflow = document.body.style.overflow;
    overlay.append(scenes);
    overlay.classList.add('qliphoth-sequence', 'active');
    overlay.hidden = false;
    overlay.setAttribute('aria-hidden', 'false');
    app.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = 'hidden';
    inertStates.forEach(([el]) => { el.inert = true; });
    const phases = clear
        ? [['cut-ready', 420], ['cut-long', 260], ['cut-short', 200], ['cut-break', 360], ['complete', 1800]]
        : [['report', 1400], ['noise', 450], ['announce', 1700], ['operation', 1600]];
    raidWarningPromise = new Promise(resolve => {
        const next = index => {
            if (index < phases.length) {
                overlay.dataset.qliphothPhase = phases[index][0];
                window.setTimeout(() => next(index + 1), phases[index][1]);
                return;
            }
            overlay.classList.add('ending-out');
            window.setTimeout(() => {
                scenes.remove();
                delete overlay.dataset.qliphothPhase;
                overlay.classList.remove('qliphoth-sequence', 'active', 'ending-out');
                overlay.hidden = true;
                overlay.setAttribute('aria-hidden', 'true');
                inertStates.forEach(([el, value]) => { el.inert = value; });
                if (previousAriaHidden === null) app.removeAttribute('aria-hidden');
                else app.setAttribute('aria-hidden', previousAriaHidden);
                document.body.style.overflow = previousOverflow;
                raidWarningPromise = null;
                resolve();
            }, 320);
        };
        next(0);
    });
    return raidWarningPromise;
}

function playRaidOverlay({
    sequence = 'intro', warningDuration = 3000, titleDuration = 1900, clearDuration = 1500,
    subtitle = 'CRITICAL THREAT DETECTED', warningText = 'WARNING', card = null
} = {}) {
    if (raidWarningPromise) return raidWarningPromise;

    const overlay = document.getElementById('raid-warning-overlay');
    const subtitleElement = overlay?.querySelector('.raid-warning-subtitle');
    const content = overlay?.querySelector('.raid-warning-content');
    const titleCard = overlay?.querySelector('.raid-title-card');
    const warningTitle = overlay?.querySelector('.raid-warning-title');
    const cardFields = [
        titleCard?.querySelector('.raid-title-episode'), titleCard?.querySelector('h2'),
        titleCard?.querySelector('p'), titleCard?.querySelector('.raid-title-threat')
    ];
    const originalCardText = cardFields.map(field => field?.textContent);
    const originalWarningText = warningTitle?.textContent;
    const originalWarningData = warningTitle?.dataset.text;
    const clearScreen = overlay?.querySelector('.raid-clear-screen');
    const app = document.querySelector('.app');
    if (!overlay || !app) return Promise.resolve();

    const inertStates = [...document.body.children]
        .filter(element => element !== overlay)
        .map(element => [element, element.inert]);
    const previousAriaHidden = app.getAttribute('aria-hidden');
    const previousOverflow = document.body.style.overflow;
    if (subtitleElement) subtitleElement.textContent = subtitle;
    if (warningTitle) {
        warningTitle.textContent = warningText;
        warningTitle.dataset.text = warningText;
    }
    if (card) {
        overlay.classList.add('emergency-sequence');
        [card.episode, card.title, card.subtitle, card.threat].forEach((value, index) => {
            if (cardFields[index] && value != null) cardFields[index].textContent = value;
        });
    }
    let hushinWings = null;
    if (card?.title === '허신 강림' && titleCard && cardFields[1]) {
        hushinWings = document.createElement('div');
        hushinWings.className = 'hushin-wings';
        hushinWings.setAttribute('aria-hidden', 'true');
        const wingTiers = [
            {
                tier: 'upper',
                outline: 'M87 42C65 34 39 19 12 3c5 13 14 23 28 32l-12-5c12 13 29 21 52 21Z',
                veins: 'M78 43C57 36 37 23 20 11M66 44C51 39 40 32 31 25M53 43l-15-9'
            },
            {
                tier: 'middle',
                outline: 'M86 48C63 46 36 39 4 30c9 11 21 19 37 23l-13-1c16 9 34 11 53 5Z',
                veins: 'M77 51C55 49 34 43 16 36M65 55c-17-2-29-6-39-11M50 55l-15-5'
            },
            {
                tier: 'lower',
                outline: 'M87 54C69 58 49 63 21 64c10 7 22 10 37 8l-10 5c15 1 29-6 37-15Z',
                veins: 'M78 60c-18 6-34 8-48 7M67 67c-11 4-21 6-28 5'
            }
        ];
        const wingHalf = side => wingTiers.map(({ tier, outline, veins }) => `
            <g class="hushin-wing-${side} hushin-wing-${tier}">
                <path d="${outline}"/><path d="${veins}"/>
            </g>`).join('');
        hushinWings.innerHTML = `
            <svg viewBox="0 0 180 82" fill="none">
                ${wingHalf('left')}
                <g transform="translate(180 0) scale(-1 1)">${wingHalf('right')}</g>
                <path class="hushin-wing-core" d="m90 36 6 14-6 15-6-15Z"/>
            </svg>`;
        titleCard.insertBefore(hushinWings, cardFields[1]);
    }

    overlay.classList.remove('active', 'title-phase', 'clear-phase', 'ending-out');
    overlay.hidden = false;
    overlay.setAttribute('aria-hidden', 'false');
    overlay.style.setProperty('--raid-warning-duration', `${warningDuration}ms`);
    inertStates.forEach(([element]) => { element.inert = true; });
    app.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = 'hidden';
    titleCard?.setAttribute('aria-hidden', 'true');
    clearScreen?.setAttribute('aria-hidden', 'true');
    content?.focus({ preventScroll: true });
    void overlay.offsetWidth;

    raidWarningPromise = new Promise(resolve => {
        const finish = () => {
            hushinWings?.remove();
            overlay.classList.remove('active', 'emergency-sequence');
            if (warningTitle) {
                warningTitle.textContent = originalWarningText;
                warningTitle.dataset.text = originalWarningData;
            }
            cardFields.forEach((field, index) => { if (field) field.textContent = originalCardText[index]; });
            overlay.classList.remove('title-phase', 'clear-phase', 'ending-out');
            overlay.hidden = true;
            overlay.setAttribute('aria-hidden', 'true');
            titleCard?.setAttribute('aria-hidden', 'true');
            clearScreen?.setAttribute('aria-hidden', 'true');
            inertStates.forEach(([element, wasInert]) => { element.inert = wasInert; });
            if (previousAriaHidden === null) app.removeAttribute('aria-hidden');
            else app.setAttribute('aria-hidden', previousAriaHidden);
            document.body.style.overflow = previousOverflow;
            raidWarningPromise = null;
            resolve();
        };
        const showTitleCard = () => {
            overlay.classList.add('title-phase');
            titleCard?.setAttribute('aria-hidden', 'false');
        };

        requestAnimationFrame(() => {
            overlay.classList.add('active');
            if (sequence === 'clear') showTitleCard();
            else if (warningText === 'WARNING' || warningText === 'EMERGENCY') {
                playAlertSound(warningText.toLowerCase());
            }
        });

        if (sequence === 'clear') {
            window.setTimeout(() => {
                overlay.classList.add('clear-phase');
                titleCard?.setAttribute('aria-hidden', 'true');
                clearScreen?.setAttribute('aria-hidden', 'false');
                window.setTimeout(() => {
                    overlay.classList.add('ending-out');
                    window.setTimeout(finish, 320);
                }, clearDuration);
            }, titleDuration);
            return;
        }

        window.setTimeout(() => {
            showTitleCard();
            window.setTimeout(() => {
                overlay.classList.add('ending-out');
                window.setTimeout(finish, 320);
            }, titleDuration);
        }, warningDuration);
    });

    return raidWarningPromise;
}

function showConfirmedEvent(event) {
    if (game.episode === 2 && event.id === 'episode-2-arcadena-war-first' && !game.qliphothOpeningPlayed) {
        game.qliphothOpeningPlayed = true;
        setBgm('arcadena');
        playQliphothSequence().then(() => {
            showConfirmedEvent(event);
            document.querySelector('#confirmed-event-modal .confirmed-event-actions button')?.focus({ preventScroll: true });
        });
        return;
    }
    if (game.episode === 1 && event.id === 'replacer-syndicate-war-first' && !game.raidWarningPlayed) {
        game.raidWarningPlayed = true;
        setBgm('replacer');
        playRaidOverlay({ sequence: 'intro' }).then(() => {
            showConfirmedEvent(event);
            document.querySelector('#confirmed-event-modal .confirmed-event-actions button')?.focus({ preventScroll: true });
        });
        return;
    }
    if (game.episode === 2 && event.id === 'episode-2-hushin-battle' && !game.hushinWarningPlayed) {
        game.hushinWarningPlayed = true;
        playRaidOverlay({
            warningText: 'EMERGENCY', subtitle: '— CRITICAL ALERT —',
            warningDuration: 2000, titleDuration: 2000,
            card: {
                episode: 'EPISODE 02 — CRITICAL ALERT',
                title: '허신 강림', subtitle: '제6종 신성침식체', threat: 'CRITICAL THREAT DETECTED'
            }
        }).then(() => {
            showConfirmedEvent(event);
            document.querySelector('#confirmed-event-modal .confirmed-event-actions button')?.focus({ preventScroll: true });
        });
        return;
    }

    const modal = document.getElementById('confirmed-event-modal');
    const kickerElement = document.getElementById('confirmed-event-kicker');
    const titleElement = document.getElementById('confirmed-event-title');
    const bodyElement = document.getElementById('confirmed-event-body');
    const actionsElement = modal?.querySelector('.confirmed-event-actions');

    if (!modal || !kickerElement || !titleElement || !bodyElement || !actionsElement) {
        console.error('확정 이벤트 창을 찾을 수 없습니다. index.html의 이벤트 모달을 확인하세요.');
        return;
    }

    actionsElement.innerHTML = '<button type="button" id="confirmed-event-confirm" class="primary-button">확인</button>';
    const confirmButton = actionsElement.querySelector('#confirmed-event-confirm');

    if (event.random) {
        game.randomEventSeenCounts[event.eventKey] = (game.randomEventSeenCounts[event.eventKey] || 0) + 1;
        event.viewCount = game.randomEventSeenCounts[event.eventKey];
        const archiveKey = getRandomEventArchiveKey(event);
        metaProgress.discoveredEventKeys ||= [];
        if (!metaProgress.discoveredEventKeys.includes(archiveKey)) {
            metaProgress.discoveredEventKeys.push(archiveKey);
            saveMetaProgress();
        }
    }
    let eventChoices = event.random && typeof event.buildChoices === 'function'
        ? event.buildChoices()
        : event.choices;
    if (event.random && Array.isArray(eventChoices)) eventChoices = [...eventChoices];

    kickerElement.textContent = event.source || '하이브컨트롤';
    titleElement.textContent = event.title;
    modal.classList.toggle('random-event', event.random === true);
    modal.classList.toggle('good-event', event.eventCategory === 'good');
    modal.classList.toggle('neutral-event', event.eventCategory === 'neutral');
    modal.classList.toggle('bad-event', event.eventCategory === 'bad');
    modal.classList.toggle('sortie-followup-event', event.operationEvent === true);
    modal.classList.toggle('combat-check-event', event.combatCheck === true || Boolean(event.combatCheck));
    modal.classList.toggle(
        'warning-event',
        event.id === 'collapse-warning-5'
            || event.id === 'episode-2-omen'
            || event.id === 'episode-2-arcadena-warning'
            || event.id === 'episode-2-lucresia-battle'
            || event.id === 'episode-2-charlotte-battle'
            || event.id === 'episode-2-hushin-battle'
            || event.id.startsWith('episode-2-arcadena-war-')
            || event.id === 'episode-1-overflow'
            || event.id === 'episode-2-overflow'
            || event.id === 'replacer-knight-battle'
            || event.id === 'replacer-syndicate-warning'
            || event.id === 'replacer-bishop-battle'
            || event.id === 'replacer-syndicate-war-first'
            || event.id === 'replacer-syndicate-war-queen'
            || event.id === 'replacer-syndicate-war-king'
            || event.gameOver === true
    );
    const battleNotice = '연전이 될 예정입니다. 출격 전대 편성을 다시 확인하십시오.';
    const bodyParagraphs = [...event.body];
    if (event.combatCheck?.nextStageId && event.combatCheck.allowDefer
        && !bodyParagraphs.some(paragraph => paragraph.includes('출격 전대 편성을 다시 확인'))) {
        bodyParagraphs.push(battleNotice);
    }
    bodyElement.innerHTML = bodyParagraphs
        .map(paragraph => paragraph.includes('출격 전대 편성을 다시 확인')
            ? `<p class="consecutive-battle-notice"><strong>연전 경고</strong><span>${escapeHTML(paragraph)}</span></p>`
            : `<p>${escapeHTML(paragraph)}</p>`)
        .join('');
    modal.classList.add('visible');
    modal.setAttribute('aria-hidden', 'false');
    if (/\bWARNING\b/i.test(event.title)) playAlertSound('warning');

    const finishEvent = choice => {
        modal.classList.remove('visible');
        modal.setAttribute('aria-hidden', 'true');
        modal.classList.remove('random-event');
        modal.classList.remove('good-event', 'neutral-event', 'bad-event');
        modal.classList.remove('combat-check-event');
        modal.classList.remove('sortie-followup-event');
        actionsElement.innerHTML = '<button type="button" id="confirmed-event-confirm" class="primary-button">확인</button>';

        batchConfirmedEvents(() => {
            game.activeConfirmedEventId = null;
            let nextFixedEvent = null;
            let gameOverEvent = null;
            let runEndType = event.gameOver ? 'defeat' : null;

            if (choice?.effects) {
                const resourceLabels = {
                    funds: '자금', eternium: '이터니움', information: '정보',
                    reputation: '평판', collapse: '붕괴율', causality: '인과율'
                };
                let resultMessage = choice.result || '랜덤 이벤트 결과';
                let effectsToApply = [...choice.effects];
                const actualChanges = [];
                let shouldRecruitRandomCharacter = choice.recruitRandomCharacter;

                if (choice.combatResolution) {
                    const battle = choice.combatResolution;
                    const combatCheck = event.combatCheck;
                    if (battle.succeeded) actualChanges.push(...awardTeamBond(
                        game.teams.filter(team => battle.teamIds?.includes(team.id)), 'storySuccess'
                    ));
                    resultMessage = battle.succeeded
                        ? combatCheck.successMessage
                        : combatCheck.failureMessage;
                    if (battle.succeeded && combatCheck.nextStageId) {
                        nextFixedEvent = confirmedEventDefinitions.find(definition =>
                            definition.id === combatCheck.nextStageId
                        ) || null;
                    }
                    if (battle.succeeded && event.id === 'replacer-syndicate-war-king') {
                        runEndType = 'victory';
                    }
                    if (battle.succeeded && event.id === 'episode-2-arcadena-war-final') {
                        runEndType = 'qliphoth-victory';
                    }
                    if (!battle.succeeded && combatCheck.gameOverOnFailure) {
                        game.gameOver = true;
                        setBgm(null);
                        gameOverEvent = {
                            id: `${event.id}-game-over`,
                            type: 'random',
                            source: '하이브컨트롤',
                            title: 'GAME OVER',
                            body: [combatCheck.failureMessage, '관리국의 작전이 종료되었습니다.'],
                            gameOver: true
                        };
                    }
                    actualChanges.push({
                        label: `전투 ${battle.succeeded ? '성공' : '실패'} · 전투력 ${battle.totalPower} / 권장 ${combatCheck.requiredPower} · 실패 확률 ${battle.failureChance}%`,
                        amount: 0,
                        unit: ''
                    });
                    game.operationRecords.unshift({
                        name: `${event.title} · ${battle.teamNames.length ? battle.teamNames.join(' · ') : '투입 전대 없음'}`,
                        result: battle.succeeded ? '전투 성공' : '전투 실패',
                        description: `전투력 ${battle.totalPower} / 권장 ${combatCheck.requiredPower} · 실패 확률 ${battle.failureChance}%${battle.succeeded ? ` · 보상 적용` : ''}`,
                        episode: game.episode,
                        turn: game.turn
                    });
                }

                if (choice.bondRecipientId != null) {
                    const recipient = game.characters.find(person => person.id === choice.bondRecipientId);
                    const amount = addBondExperience(recipient, 'traitSuccess');
                    if (amount) actualChanges.push({ label: recipient.name + ' 유대감', amount, section: '유대 성과' });
                }

                if (choice.probabilityCheck) {
                    const check = choice.probabilityCheck;
                    const team = check.teamId
                        ? game.teams.find(candidate => candidate.id === check.teamId)
                        : null;
                    const teamMembers = team
                        ? game.characters.filter(character => character.teamId === team.id)
                        : [];
                    const teamPower = team ? getOperationalTeamPower(team).total : 0;
                    const teamPowerBonus = check.teamId
                        ? Math.min(15, Math.floor(teamPower / 100) * 5)
                        : 0;
                    const successChance = Math.max(5, Math.min(95, Math.round(
                        check.baseChance
                        - Math.max(0, game.resources.collapse) * check.collapsePenaltyPerPoint
                        + (check.powerBonus || 0)
                        + teamPowerBonus
                    )));
                    const succeeded = Math.random() * 100 < successChance;
                    if (check.successRecruitRandomCharacter) {
                        shouldRecruitRandomCharacter = succeeded;
                    }
                    effectsToApply = [
                        ...effectsToApply,
                        ...(check.costs || []),
                        ...(succeeded ? check.successEffects : check.failureEffects)
                    ];
                    resultMessage = `${succeeded ? check.successMessage : check.failureMessage} (성공 확률 ${successChance}%)`;
                    if (team) {
                        game.operationRecords.unshift({
                            name: `${team.name} · 긴급 봉쇄 작전`,
                            result: succeeded ? '작전 성공' : '작전 실패',
                            description: `전투력 ${teamPower} · 성공 확률 ${successChance}%`,
                            episode: game.episode,
                            turn: game.turn
                        });
                    }
                }

                const resourceChanges = effectsToApply.map(effect => {
                    const before = effect.resource === 'causality'
                        ? game.resources.causality
                        : game.resources[effect.resource];
                    const eventMultiplier = event.random && effect.amount > 0 && effect.resource !== 'collapse'
                        && game.characters.some(character =>
                            characterCatalog.find(entry => entry.id === character.id)
                                ?.passives?.eventResourceMultiplier > 1
                        )
                        ? Math.max(...game.characters.map(character =>
                            characterCatalog.find(entry => entry.id === character.id)
                                ?.passives?.eventResourceMultiplier || 1
                        ))
                        : 1;
                    const effectAmount = Math.round(effect.amount * eventMultiplier);
                    if (effect.resource === 'collapse') changeCollapse(effectAmount, { event: true });
                    else if (effect.resource === 'causality') changeCausality(effectAmount);
                    else changeResource(effect.resource, effectAmount);
                    return {
                        label: resourceLabels[effect.resource],
                        amount: (effect.resource === 'causality' ? game.resources.causality : game.resources[effect.resource]) - before
                    };
                });
                actualChanges.push(...resourceChanges);

                if (choice.sortieContinuation) {
                    actualChanges.push(...resolveSortieContinuation(choice.sortieContinuation));
                }

                if (choice.discoverDiveSite && !game.discoveredDiveSites.some(
                    site => site.id === choice.discoverDiveSite.id
                )) {
                    game.discoveredDiveSites.push(choice.discoverDiveSite);
                    actualChanges.push({ label: '새로운 다이브 장소', amount: 1, unit: '곳' });
                }
                if (choice.createActiveOperation) {
                    const activeOperation = createActiveOperationOpportunity(choice.createActiveOperation);
                    actualChanges.push({ label: activeOperation.name, amount: 1, unit: '건' });
                }
                if (choice.setEventFlags) Object.assign(game.eventFlags, choice.setEventFlags);
                if (choice.turnEffect) {
                    game.activeEventEffects ||= [];
                    game.activeEventEffects.push({
                        ...choice.turnEffect,
                        turnsRemaining: choice.turnEffect.durationTurns
                    });
                    actualChanges.push({
                        label: `지속 효과 · ${choice.turnEffect.name} (${choice.turnEffect.durationTurns}턴)`,
                        amount: 0,
                        unit: ''
                    });
                }
                if (choice.followUpEvent) {
                    const preparedFollowUp = prepareRandomEventDefinition(choice.followUpEvent);
                    const followUpChoices = preparedFollowUp.buildChoices
                        ? preparedFollowUp.buildChoices()
                        : preparedFollowUp.choices;
                    const followUp = {
                        ...preparedFollowUp,
                        choices: followUpChoices,
                        buildChoices: null,
                        id: `${event.id}-follow-up-${game.turn}`,
                        eventKey: `${event.eventKey}:follow-up:${game.turn}`,
                        eventCategory: event.eventCategory || 'good',
                        type: 'random',
                        source: '하이브컨트롤',
                        random: true
                    };
                    confirmedEventDefinitions.push(followUp);
                    queueConfirmedEvent(followUp);
                }
                if (shouldRecruitRandomCharacter) {
                    const candidates = characterCatalog.filter(character =>
                        isNormalRecruitCandidate(character)
                        && !hasOwnedCharacterIdentity(character.id)
                    );
                    const rates = getRecruitmentRates(game.resources.reputation);
                    let recruited = chooseRecruitmentCharacter(candidates, rates, 'random', []);

                    // 활성 네임드 인물이 없고 평판 때문에 N/R 확률이 0인 경우에도
                    // 무작위 탐색에서 사용할 수 있는 R 일반 사원으로 영입을 보장합니다.
                    if (!recruited) {
                        recruited = {
                            name: pickRandomItem(genericRecruitPool.R),
                            rarity: 'R',
                            generic: true,
                            region: null
                        };
                    }

                    const nextCharacterId = Math.max(
                        ...game.characters.map(person => person.id),
                        ...characterCatalog.map(character => character.id)
                    ) + 1;
                    game.characters.push({
                        id: recruited.generic ? nextCharacterId : recruited.id,
                        name: recruited.name,
                        rarity: recruited.rarity,
                        region: recruited.region || null,
                        generic: Boolean(recruited.generic),
                        teamId: null,
                        acquiredTurn: game.turn
                    });
                    recordCharacterDiscovery(game.characters[game.characters.length - 1]);
                    const acquisitionChanges = applyCharacterAcquisitionEffects(
                        game.characters[game.characters.length - 1]
                    );
                    actualChanges.push(...acquisitionChanges);
                    actualChanges.push({
                        label: `${recruited.name} (${recruited.rarity}) 영입`,
                        amount: 1,
                        unit: '명'
                    });
                    resultMessage = `${recruited.name} (${recruited.rarity})이(가) 관리국에 합류했습니다.`;
                }
                if (event.random) {
                    const previouslyChosen = game.randomEventChosenChoices[event.eventKey] || [];
                    const chosenIndex = Number.isInteger(choice.archiveChoiceIndex)
                        ? choice.archiveChoiceIndex
                        : eventChoices.indexOf(choice);
                    if (chosenIndex >= 0 && !previouslyChosen.includes(chosenIndex)) {
                        previouslyChosen.push(chosenIndex);
                    }
                    game.randomEventChosenChoices[event.eventKey] = previouslyChosen;
                }
                game.confirmedEvents.push(event.id);
                if (currentPage === 'characters') renderCharacters();
                showActionToast(resultMessage, actualChanges.length
                    ? actualChanges
                    : [{ label: '자원 변동 없음', amount: 0, unit: '' }]);
            } else if (event.onConfirm) {
                event.onConfirm();
            }
            if (!choice?.effects) game.confirmedEvents.push(event.id);

            if (event.fixed) {
                const fixedRecord = game.operationRecords.find(record =>
                    record.fixedEvent && record.eventId === event.id
                );
                if (fixedRecord) {
                    fixedRecord.unresolved = false;
                    fixedRecord.unread = false;
                    fixedRecord.result = choice?.combatResolution
                        ? `완료 · 전투 ${choice.combatResolution.succeeded ? '성공' : '실패'}`
                        : '확인 완료';
                    fixedRecord.description = choice?.combatResolution
                        ? `전투력 ${choice.combatResolution.totalPower} / 권장 ${event.combatCheck.requiredPower}`
                        : '고정 이벤트를 확인했습니다.';
                    updateOperationsNotification();
                }
            }

            if (nextFixedEvent) queueConfirmedEvent(nextFixedEvent);
            if (gameOverEvent) {
                confirmedEventDefinitions.push(gameOverEvent);
                queueConfirmedEvent(gameOverEvent);
            }

            if (currentPage === 'characters') {
                renderCharacters();
            }

            if (event.confirmationToast) {
                showActionToast(event.confirmationToast.title, event.confirmationToast.changes);
            }
            if (runEndType === 'qliphoth-victory') {
                game.raidEnding = true;
                playQliphothSequence({ clear: true }).then(() => {
                    game.raidEnding = false;
                    finishRun('victory');
                });
            } else if (runEndType === 'victory') {
                game.raidEnding = true;
                playRaidOverlay({ sequence: 'clear', titleDuration: 1500, clearDuration: 1500 })
                    .then(completeEpisodeOne);
            } else if (runEndType) {
                finishRun(runEndType);
            }
        });
    };

    if (event.combatCheck) {
        const { requiredPower, maxTeams } = event.combatCheck;
        const assignedTeams = game.teams.filter(team =>
            game.characters.some(character => character.teamId === team.id)
        );
        bodyElement.insertAdjacentHTML('beforeend', `
            <div class="combat-check-panel">
                <strong>전투 소대 선택 · 최대 ${maxTeams}개</strong>
                <div class="combat-check-team-list">
                    ${assignedTeams.length ? assignedTeams.map(team => {
                        const power = getOperationalTeamPower(team).total;
                        return `<label><input type="checkbox" data-combat-check-team value="${team.id}"><span>${escapeHTML(team.name)}<small>전투력 ${power}</small></span></label>`;
                    }).join('') : '<p>출격할 수 있는 전대가 없습니다. 조직 관리에서 전대를 편성하세요.</p>'}
                </div>
                <p id="combat-check-summary">선택 0 / ${maxTeams}개 · 전투력 0 / 권장 ${requiredPower}</p>
            </div>
        `);
        const canDefer = event.combatCheck.allowDefer !== false;
        actionsElement.innerHTML = assignedTeams.length
            ? `<button type="button" class="primary-button" data-combat-check-start disabled>전투 판정</button>${canDefer ? '<button type="button" class="secondary-button" data-fixed-event-defer>확인</button>' : ''}`
            : `<button type="button" class="primary-button" data-combat-open-organization>조직 관리에서 편성</button>${canDefer ? '<button type="button" class="secondary-button" data-fixed-event-defer>확인</button>' : ''}`;

        const updateCombatSummary = () => {
            const checked = [...bodyElement.querySelectorAll('[data-combat-check-team]:checked')];
            const teams = game.teams.filter(team => checked.some(input => Number(input.value) === team.id));
            const power = teams.reduce((total, team) => total + getOperationalTeamPower(team).total, 0);
            const effectivePower = getTeamupRequiredPower(requiredPower, teams);
            const failureChance = power < effectivePower
                ? Math.min(100, Math.ceil(((effectivePower - power) / effectivePower) * 100))
                : 0;
            const summary = bodyElement.querySelector('#combat-check-summary');
            if (summary) {
                summary.textContent = `선택 ${checked.length} / ${maxTeams}개 · 전투력 ${power} / 권장 ${effectivePower} · 실패 확률 ${failureChance}%`;
                summary.classList.toggle('power-ready', power >= effectivePower);
            }
            const startButton = actionsElement.querySelector('[data-combat-check-start]');
            if (startButton) startButton.disabled = checked.length === 0;
        };

        bodyElement.querySelectorAll('[data-combat-check-team]').forEach(input => {
            input.addEventListener('change', () => {
                const checked = bodyElement.querySelectorAll('[data-combat-check-team]:checked');
                if (checked.length > maxTeams) input.checked = false;
                updateCombatSummary();
            });
        });

        actionsElement.querySelector('[data-combat-open-organization]')?.addEventListener('click', () => {
            modal.classList.remove('visible');
            modal.setAttribute('aria-hidden', 'true');
            navigateTo('organization');
        });

        actionsElement.querySelector('[data-fixed-event-defer]')?.addEventListener('click', () => {
            modal.classList.remove('visible');
            modal.setAttribute('aria-hidden', 'true');
            game.activeConfirmedEventId = null;
            showNextConfirmedEvent();
        });

        actionsElement.querySelector('[data-combat-check-start]')?.addEventListener('click', () => {
            const selectedIds = [...bodyElement.querySelectorAll('[data-combat-check-team]:checked')].map(input => Number(input.value));
            const selectedTeams = game.teams.filter(team => selectedIds.includes(team.id)).slice(0, maxTeams);
            const totalPower = selectedTeams.reduce((total, team) => total + getOperationalTeamPower(team).total, 0);
            const effectivePower = getTeamupRequiredPower(requiredPower, selectedTeams);
            const failureChance = totalPower < effectivePower
                ? Math.min(100, Math.ceil(((effectivePower - totalPower) / effectivePower) * 100))
                : 0;
            const succeeded = resolveCharacterBattleOutcome(selectedTeams, () =>
                Math.random() * 100 >= failureChance ? '성공' : '실패') !== '실패';
            const successEffects = event.combatCheck.successEffects || [
                ...(event.combatCheck.causalityReward ? [{ resource: 'causality', amount: event.combatCheck.causalityReward }] : []),
                ...(event.combatCheck.reputationReward ? [{ resource: 'reputation', amount: event.combatCheck.reputationReward }] : [])
            ];
            const failureEffects = event.combatCheck.failureEffects || (
                event.combatCheck.failureCollapse
                    ? [{ resource: 'collapse', amount: event.combatCheck.failureCollapse }]
                    : []
            );
            finishEvent({
                effects: succeeded ? successEffects : failureEffects,
                combatResolution: {
                    teamNames: selectedTeams.map(team => team.name),
                    teamIds: selectedTeams.map(team => team.id),
                    totalPower,
                    requiredPower: effectivePower,
                    failureChance,
                    succeeded
                }
            });
        });
        return;
    }

    if ((event.random || event.operationEvent) && Array.isArray(eventChoices)) {
        const previouslyChosen = game.randomEventChosenChoices[event.eventKey] || [];
        const resourceLabels = {
            funds: '자금', eternium: '이터니움', information: '정보',
            reputation: '평판', collapse: '붕괴율'
        };
        const isChoiceAffordable = choice => [
            ...(choice.effects || []),
            ...(choice.probabilityCheck?.costs || [])
        ].filter(effect => effect.resource !== 'collapse' && effect.amount < 0)
            .every(effect => game.resources[effect.resource] >= Math.abs(effect.amount));
        if (eventChoices.length && !eventChoices.some(isChoiceAffordable)) {
            eventChoices.push({
                label: '현재 자원으로 가능한 대응이 없어 사건을 보류한다',
                result: '자원이 부족해 이번 대응을 보류했습니다.',
                previewText: '자원 변동 없음',
                effects: []
            });
        }
        const originalBodyMarkup = event.body
            .map(paragraph => `<p>${escapeHTML(paragraph)}</p>`)
            .join('');
        const renderEventChoices = () => {
            titleElement.textContent = event.title;
            bodyElement.innerHTML = originalBodyMarkup;
            actionsElement.innerHTML = eventChoices.map((choice, index) => {
                const revealReward = event.operationEvent || (event.viewCount >= 2 && previouslyChosen.includes(index));
                const canAfford = isChoiceAffordable(choice);
                const rewardText = revealReward
                        ? choice.previewText || (choice.recruitRandomCharacter
                        ? '무작위 인물 1명 영입'
                        : (choice.effects?.length ? choice.effects.map(effect => {
                        const sign = effect.amount > 0 ? '+' : '';
                        const unit = effect.resource === 'collapse' ? '%' : '';
                        return `${resourceLabels[effect.resource]} ${sign}${effect.amount}${unit}`;
                    }).join(' · ') : choice.discoverDiveSite ? '새로운 다이브 장소 발견' : '자원 변동 없음'))
                    : '???';
                return `
                    <button type="button" class="event-choice-button" data-event-choice="${index}" ${canAfford ? '' : 'disabled'}>
                        <span class="event-choice-label">${escapeHTML(choice.label)}</span>
                        <span class="event-choice-reward ${revealReward ? 'revealed' : 'hidden'}">
                            <span>예상 보상</span><strong>${escapeHTML(choice.previewText || rewardText)}</strong>
                        </span>
                        ${canAfford ? '' : '<span class="event-choice-unavailable">필요 자원이 부족합니다</span>'}
                    </button>
                `;
            }).join('');
            actionsElement.querySelectorAll('[data-event-choice]').forEach(button => {
                button.onclick = () => {
                    const choiceIndex = Number(button.dataset.eventChoice);
                    const choice = eventChoices[choiceIndex];
                    if (choice.traitCharacterSelection) {
                        openTraitCharacterPicker(choice, choiceIndex);
                    } else {
                        finishEvent(choice);
                    }
                };
            });
        };

        const openTraitCharacterPicker = (parentChoice, parentChoiceIndex) => {
            const selection = parentChoice.traitCharacterSelection;
            const specialists = getTraitCharacters(selection.trait);
            const selectionPrompts = {
                combat: '누구를 투입시키겠습니까?',
                insight: '누구에게 분석을 맡기겠습니까?',
                command: '누구에게 지휘를 맡기겠습니까?',
                negotiation: '누구에게 협상을 맡기겠습니까?',
                handiness: '누구에게 복구를 맡기겠습니까?',
                management: '누구에게 물자 운용을 맡기겠습니까?',
                intelligence: '누구에게 첩보를 맡기겠습니까?',
                exploration: '누구에게 탐색을 맡기겠습니까?'
            };
            titleElement.textContent = selectionPrompts[selection.trait] || '누구를 선택하시겠습니까?';
            bodyElement.innerHTML = `<p>${escapeHTML(characterTraitLabels[selection.trait])} 특성을 가진 보유 인물 중 한 명을 선택하세요.</p>`;
            const traitRewardKnown = event.viewCount >= 2 && (game.randomEventChosenChoices[event.eventKey] || []).includes(parentChoiceIndex);
            const traitRewardText = traitRewardKnown
                ? getEffectPreview(selection.effects || [])
                : '???';
            actionsElement.innerHTML = specialists.map((specialist, index) => `
                <button type="button" class="event-choice-button" data-trait-candidate="${index}">
                    <span class="event-choice-label">${escapeHTML(specialist.name)} · ${escapeHTML(characterTraitLabels[selection.trait])}</span>
                    <span class="event-choice-reward ${traitRewardKnown ? 'revealed' : 'hidden'}"><span>예상 보상</span><strong>${escapeHTML(traitRewardText)}</strong></span>
                </button>
            `).join('') + '<button type="button" class="secondary-button" data-trait-picker-back>뒤로</button>';

            actionsElement.querySelectorAll('[data-trait-candidate]').forEach(button => {
                button.onclick = () => {
                    const specialist = specialists[Number(button.dataset.traitCandidate)];
                    const rewardChoice = {
                        label: `${specialist.name} · ${characterTraitLabels[selection.trait]} 대응`,
                        result: (selection.result || `${specialist.name}이(가) 특성을 살려 사건에 대응했습니다.`).replaceAll('{name}', specialist.name),
                        effects: selection.effects || [],
                        bondRecipientId: specialist.id,
                        archiveChoiceIndex: parentChoiceIndex
                    };
                    finishEvent(rewardChoice);
                };
            });
            actionsElement.querySelector('[data-trait-picker-back]')?.addEventListener('click', renderEventChoices);
        };

        renderEventChoices();
    } else {
        confirmButton.onclick = () => finishEvent(null);
    }
}


function showTurnActionResult(title, changes, completedTechnologyLevel) {
    if (completedTechnologyLevel === null) {
        showActionToast(title, changes);
        return;
    }

    showActionToast(`T${completedTechnologyLevel} 기술해금 완료`, [
        ...changes,
        { label: '세계 기술 수준', amount: completedTechnologyLevel, unit: '단계' }
    ]);
}


// ========================================
// 페이지 전환
// ========================================

let currentPage = 'dashboard';
let selectedCharacterId = null;


// 브라우저 뒤로 가기와 게임 내부 뒤로 가기를 연결
function syncBrowserHistory(page, replace = false) {
    const state = {
        counterEffect: true,
        page
    };

    if (replace) {
        history.replaceState(state, '', `#${page}`);
    } else {
        history.pushState(state, '', `#${page}`);
    }
}


const pageInfo = {
    dashboard: {
        title: '관리국 상황실',
        description: '관리자 권한으로 현재 상황과 조직의 상태를 확인합니다.'
    },
    characters: {
        title: '인물 관리',
        description: '현재 관리자의 관할에 있는 인물들을 관리합니다.'
    },
    operations: {
        title: '작전 기록',
        description: '관리국에서 수행한 출격 및 작전 결과를 확인합니다.'
    },
    sortie: {
        title: '출격 작전',
        description: '작전 유형을 선택하고 편성된 전대를 출격시킵니다.'
    },
    information: {
        title: '정보',
        description: '현재 관리국이 확보하고 있는 정보를 확인합니다.'
    },
    organization: {
        title: '조직 관리',
        description: '관할 인물들을 전대로 편성하고 관리합니다.'
    },
    technology: {
        title: '기술해금',
        description: '기술 지식을 전파하여 세계의 테크 수준을 향상시킵니다.'
    },
    'event-archive': {
        title: '사건 기록',
        description: '랜덤 이벤트와 각 선택지의 예상 결과를 미리 확인합니다.'
    },
    'character-archive': {
        title: '인물 도감',
        description: '활성 및 미활성 인물의 등급, 소속, 전투 정보를 확인합니다.'
    }
};


function navigateTo(page, options = {}) {
    if (!pageInfo[page]) return;
    if (page === currentPage && !options.force) return;

    if (!options.skipHistory) {
        syncBrowserHistory(page, options.replaceHistory === true);
    }

    currentPage = page;
    selectedCharacterId = null;

    document.querySelectorAll('.nav-item[data-page]').forEach(item => {
        item.classList.toggle(
            'active',
            item.dataset.page === (page === 'sortie' ? 'dashboard' : page)
        );
    });

    const dashboard = document.getElementById('dashboard-view');
    const pageView = document.getElementById('page-view');

    const heading = document.querySelector('.page-heading h1');
    const description = document.querySelector('.page-heading p');
    const backButton = document.getElementById('page-back-button');

    if (page === 'dashboard') {
        dashboard.hidden = false;
        pageView.hidden = true;
    } else {
        dashboard.hidden = true;
        pageView.hidden = false;

        renderPage();
    }

    if (heading) {
        heading.textContent = pageInfo[page].title;
    }

    if (description) {
        description.textContent = pageInfo[page].description;
    }

    if (backButton) {
        backButton.hidden = page === 'dashboard';
    }
}


// 뒤로 가기 버튼
function goBack() {
    // 앱 내부에서 이동한 기록이 있으면 브라우저 기록을 이용한다.
    if (history.state && history.state.counterEffect) {
        if (history.state.page !== 'dashboard') {
            history.back();
            return;
        }
    }

    // 기록이 없는 예외 상황에서는 상황실로 이동한다.
    navigateTo('dashboard');
}


// 브라우저 자체의 뒤로 가기 / 앞으로 가기 처리
window.addEventListener('popstate', event => {
    const state = event.state;

    if (state && state.counterEffect && pageInfo[state.page]) {
        navigateTo(state.page, { skipHistory: true, force: true });
    } else {
        navigateTo('dashboard', { skipHistory: true, force: true });
    }
});


// 최초 진입 화면을 브라우저 기록에 등록
if (!history.state || !history.state.counterEffect) {
    syncBrowserHistory('dashboard', true);
}


// 사이드바 클릭 이벤트
document.querySelectorAll('.nav-item[data-page]').forEach(item => {
    item.addEventListener('click', () => {
        navigateTo(item.dataset.page);
    });
});


// ========================================
// 페이지 렌더링
// ========================================

function renderPage() {
    const pageView = document.getElementById('page-view');

    if (!pageView) return;

    switch (currentPage) {
        case 'characters':
            renderCharacters();
            break;

        case 'operations':
            renderOperations();
            break;

        case 'sortie':
            renderSortie();
            break;

        case 'information':
            renderInformation();
            break;

        case 'organization':
            renderOrganization();
            break;

        case 'technology':
            renderTechnology();
            break;

        case 'event-archive':
            renderEventArchive();
            break;

        case 'character-archive':
            renderCharacterArchive();
            break;
    }
}


// ========================================
// 인물 관리
// ========================================

function getRecruitmentRates(reputation) {
    const rates = { N: 45, R: 34, SR: 15, SSR: 5, UR: 1 };
    const reputationSteps = Math.min(15, Math.floor(Math.max(0, reputation) / 100));

    for (let step = 1; step <= reputationSteps; step += 1) {
        if (step <= 7) {
            const fromRare = Math.min(5, rates.R);
            const fromNormal = Math.min(5, rates.N);
            rates.R -= fromRare;
            rates.SR += fromRare;
            rates.N -= fromNormal;
            rates.SSR += fromNormal;
        } else {
            const fromNormal = Math.min(5, rates.N);
            const fromSr = Math.min(5, Math.max(0, rates.SR - 10));
            rates.N -= fromNormal;
            rates.SSR += fromNormal;
            rates.SR -= fromSr;
            rates.SSR += fromSr;
        }
    }

    // 평판 700 이후 SSR 확률 일부를 UR로 옮겨, 평판 1500에서 UR 10%가 됩니다.
    const urIncrease = Math.min(
        9,
        Math.max(0, reputationSteps - 7) + (reputationSteps >= 15 ? 1 : 0)
    );
    rates.SSR -= urIncrease;
    rates.UR += urIncrease;

    // 탐색으로 얻을 수 있는 UR을 모두 확보하면 UR 확률을 SSR에 합칩니다.
    const availableExplorationUr = characterCatalog.some(character =>
        character.enabled === true
        && character.rarity === 'UR'
        && (character.specialAcquisitionOnly || character.directRecruitment)
        && isCharacterEpisodeUnlocked(character)
        && !hasOwnedCharacterIdentity(character.id)
    );
    if (!availableExplorationUr) {
        rates.SSR += rates.UR;
        rates.UR = 0;
    }

    return rates;
}

const genericRecruitPool = {
    N: ['소총병', '방패병', '저격병', '부동저격병', '스페로우'],
    R: ['돌격병', '억제기', '스팅어 거너', '라이노', '채리엇', '제압병', '어설트 트루퍼', '유탄소총병', '스팅어 대공포병', '아이언사이드', '박격포 공격대']
};
const genericRecruitShares = { N: 0.75, R: 0.6, SR: 0, SSR: 0, UR: 0 };

function pickRandomItem(items) {
    return items.length ? items[Math.floor(Math.random() * items.length)] : null;
}

function getAvailableSpecialAcquisitionCharacters(regionId) {
    return characterCatalog.filter(character =>
        character.enabled === true
        && isCharacterEpisodeUnlocked(character)
        && character.specialAcquisition
        && (regionId === 'random' || character.specialAcquisition.region === regionId)
        && !hasOwnedCharacterIdentity(character.id)
    );
}

function rollSpecialAcquisitionCharacter(regionId, roll = Math.random(), excludedIds = new Set()) {
    let cumulativeChance = 0;
    for (const character of getAvailableSpecialAcquisitionCharacters(regionId)) {
        if (excludedIds.has(character.id)) continue;
        cumulativeChance += character.specialAcquisition.chance;
        if (roll < cumulativeChance) return character;
    }
    return null;
}

function rollRecruitmentRarity(candidates, rates) {
    const rarities = ['N', 'R', 'SR', 'SSR', 'UR'].filter(rarity => {
        const hasNamed = candidates.some(character => character.rarity === rarity);
        const hasGeneric = Boolean(genericRecruitPool[rarity]?.length);
        return rates[rarity] > 0 && (hasNamed || hasGeneric);
    });
    const totalWeight = rarities.reduce((total, rarity) => total + rates[rarity], 0);
    if (!totalWeight) return null;

    let roll = Math.random() * totalWeight;
    for (const rarity of rarities) {
        roll -= rates[rarity];
        if (roll < 0) return rarity;
    }
    return rarities[rarities.length - 1];
}

function chooseCharacterOfRarity(
    rarity,
    candidates,
    excludedIds = new Set(),
    excludedGenericNames = new Set()
) {
    const named = candidates.filter(character =>
        character.rarity === rarity && !excludedIds.has(character.id)
    );
    const generic = (genericRecruitPool[rarity] || []).filter(
        name => !excludedGenericNames.has(name)
    );
    const chooseGeneric = generic.length > 0 && (
        named.length === 0 || Math.random() < genericRecruitShares[rarity]
    );

    if (chooseGeneric) {
        return {
            name: pickRandomItem(generic),
            rarity,
            generic: true,
            region: null
        };
    }
    return pickRandomItem(named);
}

function chooseRecruitmentCharacter(candidates, rates, regionId, boostItems) {
    // 요구 우선순위: 등급을 먼저 굴리고, 그다음 지역 소속 여부를 적용합니다.
    const rarity = rollRecruitmentRarity(candidates, rates);
    if (!rarity) return null;

    const isRandomSearch = regionId === 'random';
    const regionalCandidates = isRandomSearch
        ? candidates
        : candidates.filter(character => character.region === regionId);
    const sameRarityRegional = regionalCandidates.filter(character => character.rarity === rarity);
    const matchingBoostIndex = boostItems.findIndex(item => item.region === regionId);

    if (matchingBoostIndex !== -1) {
        const boost = boostItems[matchingBoostIndex];
        const boostedTarget = boost.targetId === null
            ? boost.targetGeneric && boost.targetRarity === rarity
                ? { name: boost.targetName, rarity, generic: true, region: null }
                : pickRandomItem(sameRarityRegional.length ? sameRarityRegional : regionalCandidates)
            : candidates.find(character =>
                character.id === boost.targetId && character.rarity === rarity
            );

        if (boostedTarget) {
            // 지역 영입 정보는 등급 판정 이후 해당 등급의 지역 인물을 70%로 지정합니다.
            boostItems.splice(matchingBoostIndex, 1);
            if (Math.random() < 0.7) return boostedTarget;

            const excludedTarget = new Set(boostedTarget.id === undefined ? [] : [boostedTarget.id]);
            const excludedGenericNames = new Set(boostedTarget.generic ? [boostedTarget.name] : []);
            const otherRegional = sameRarityRegional.filter(
                character => character.id !== boostedTarget.id
            );
            if (otherRegional.length && !isRandomSearch && Math.random() < 0.5) {
                return pickRandomItem(otherRegional);
            }
            return chooseCharacterOfRarity(rarity, candidates, excludedTarget, excludedGenericNames);
        }
    }

    if (sameRarityRegional.length && !isRandomSearch) {
        if (Math.random() < 0.5) return pickRandomItem(sameRarityRegional);

        const regionalIds = new Set(sameRarityRegional.map(character => character.id));
        const nonRegionalNamed = candidates.filter(character =>
            character.rarity === rarity && !regionalIds.has(character.id)
        );
        return chooseCharacterOfRarity(rarity, nonRegionalNamed);
    }

    if (!isRandomSearch && regionalCandidates.length) {
        // 선택 지역에 해당 등급 인물이 없다면 그 지역의 인물을 우선 영입합니다.
        return pickRandomItem(regionalCandidates);
    }

    // 해당 지역의 전체 소속 인물이 없으면 전체 후보에서 이미 판정한 등급을 사용합니다.
    return chooseCharacterOfRarity(rarity, candidates);
}

function getCharacterCatalogEntry(character) {
    return characterCatalog.find(entry => entry.id === character.id) || null;
}

function getTraitCharacters(trait) {
    return game.characters
        .map(character => {
            const profile = getCharacterCatalogEntry(character);
            return profile && getActiveCharacterTraits(character).includes(trait) ? { ...character } : null;
        })
        .filter(Boolean)
        .sort((left, right) => left.name.localeCompare(right.name, 'ko'));
}

function createTraitSelectionChoice(trait, outcome) {
    const rewardPreview = (outcome.effects || []).map(effect => {
        const label = randomEventResourceLabels[effect.resource] || effect.resource;
        const unit = ['collapse', 'causality'].includes(effect.resource) ? '%' : '';
        return `${label} ${effect.amount > 0 ? '+' : ''}${effect.amount}${unit}`;
    }).join(' · ') || '자원 변동 없음';
    return {
        label: outcome.label,
        result: outcome.result,
        preserveAmounts: true,
        previewText: rewardPreview,
        effects: [],
        traitCharacterSelection: { trait, result: outcome.result, effects: outcome.effects || [] }
    };
}

function buildTraitSelectionChoices(options) {
    return options
        .filter(option => getTraitCharacters(option.trait).length > 0)
        .map(option => createTraitSelectionChoice(option.trait, option));
}

function getCharacterTraitMarkup(character) {
    const profile = getCharacterCatalogEntry(character) || character;
    const parts = [];
    if (profile.personnelType) {
        const label = personnelTypeLabels[profile.personnelType] || profile.personnelType;
        parts.push(`<span class="personnel-type personnel-type-${escapeHTML(profile.personnelType)}">${escapeHTML(label)}</span>`);
    }
    if (Array.isArray(profile.traits)) {
        const level = getBondLevel(character.id);
        parts.push(...profile.traits.map((trait, index) => level >= getTraitUnlockLevel(profile.traits, index)
            ? escapeHTML(characterTraitLabels[trait] || trait)
            : escapeHTML(characterTraitLabels[trait] || trait) + ' (Lv.' + getTraitUnlockLevel(profile.traits, index) + ' 잠김)'));
    }
    return parts.join(' · ');
}

function getCharacterTraitText(character) {
    const profile = getCharacterCatalogEntry(character) || character;
    const parts = [];
    if (profile.personnelType) parts.push(personnelTypeLabels[profile.personnelType] || profile.personnelType);
    if (Array.isArray(profile.traits)) {
        parts.push(...getActiveCharacterTraits(character).map(trait => characterTraitLabels[trait] || trait));
    }
    return parts.join(' · ');
}

function isCharacterEpisodeUnlocked(character) {
    return !character.episodeRequired || game.episode >= character.episodeRequired;
}

function isNormalRecruitCandidate(character) {
    return character.enabled === true
        && isCharacterEpisodeUnlocked(character)
        && !character.awakeningOnly
        && !character.specialAcquisitionOnly
        && !character.nonCombat;
}

function isRecruitmentCandidate(character) {
    if (!isCharacterEpisodeUnlocked(character)) return false;
    const namedRecruitmentRarity = (['SR', 'SSR'].includes(character.rarity) || character.recruitmentAvailable === true)
        && !character.awakeningOnly
        && !character.specialAcquisitionOnly
        && !character.nonCombat;
    return isNormalRecruitCandidate(character)
        || namedRecruitmentRarity
        || (
            character.enabled === true
            && character.rarity === 'UR'
            && character.specialAcquisitionOnly
            && !hasOwnedCharacterIdentity(character.id)
        );
}

function getCharacterRarity(character) {
    return getCharacterCatalogEntry(character)?.rarity || character.rarity || 'N';
}

function getCharacterBaseCombatPower(character) {
    const definition = getCharacterCatalogEntry(character);
    if (definition?.nonCombat || character.nonCombat) return 0;
    const rarity = getCharacterRarity(character);
    const generic = character.generic === true;
    const basePower = ({ UR: 200, SSR: 150, SR: 100, R: generic ? 50 : 60, N: generic ? 20 : 30 })[rarity] || 0;
    return Math.round(basePower * (definition?.combatMultiplier || 1));
}

const technologyCombatBonuses = {
    2: { flat: 50, pureMultiplier: 1.1 },
    3: { flat: 75, pureMultiplier: 1.2 },
    4: { flat: 90, pureMultiplier: 1.3 },
    5: { flat: 100, pureMultiplier: 1.4 }
};

function getTechnologyCombatAdjustment() {
    return Object.entries(technologyCombatBonuses).reduce((total, [tier, bonus]) => {
        if (game.technology.level < Number(tier)) return total;
        total.flat += bonus.flat;
        total.pureMultiplier += bonus.pureMultiplier;
        return total;
    }, { flat: 0, pureMultiplier: 0 });
}

function getCharacterTechnologyPower(basePower, adjustment = getTechnologyCombatAdjustment()) {
    if (!basePower || !adjustment.pureMultiplier) return basePower;
    return Math.floor(basePower * adjustment.pureMultiplier + adjustment.flat);
}

function getCharacterSquad(character) {
    return getCharacterCatalogEntry(character)?.squad || character.squad || null;
}

function getCharacterDisplayName(character) {
    const partnerId = character.id === 68 ? 72 : character.id === 72 ? 68 : null;
    const sameTeamMembers = character.teamId == null
        ? []
        : game.characters.filter(person => person.teamId === character.teamId);
    const partnerIsPresent = partnerId !== null && sameTeamMembers.some(person => person.id === partnerId);
    const hasMazeMember = hasMazeLeadership(character, sameTeamMembers);
    if (partnerIsPresent && hasMazeMember) return character.id === 68 ? '예고르' : '발레리';
    if (partnerId !== null) return getCharacterCatalogEntry(character)?.name || character.name;
    return character.name;
}

function getCharacterUnitType(character) {
    const definition = getCharacterCatalogEntry(character);
    if (definition?.unitType) return definition.unitType;
    if (definition?.personnelType) return definition.personnelType === 'counter' ? null : definition.personnelType;
    const name = character.name;
    const mechNames = new Set(['스페로우', '라이노', '채리엇', '터미네이터']);
    const soldierNames = new Set([
        '소총병', '방패병', '저격병', '부동저격병', '돌격병', '억제기', '스팅어 거너',
        '제압병', '어설트 트루퍼', '유탄소총병', '스팅어 대공포병', '아이언사이드',
        '박격포 공격대', '예고르', '관리국 총병', '관리국 방패병'
    ]);
    if (mechNames.has(name)) return 'mechanic';
    if (soldierNames.has(name)) return 'soldier';
    return null;
}

function hasCharacterUnitType(character, type) {
    const definition = getCharacterCatalogEntry(character);
    return definition?.unitTypes?.includes(type) || getCharacterUnitType(character) === type;
}

function getCharacterSquadBonus(character, sameTeamMembers) {
    return getTeamupPowerBonus(character, sameTeamMembers);
}

function getSortieSquadModifiers(teams) {
    return getTeamupModifiers(teams);
}

function getTeamCombatPower(members) {
    const basePower = members.reduce((sum, member) => sum + getCharacterBaseCombatPower(member), 0);
    const individualTotal = members.reduce((sum, member) => {
        const power = getCharacterCombatPower(member, { teamMembers: members });
        // 솔라코덱스의 레일리는 유나의 전투력을 이어받습니다.
        return sum + power * (member.id === 123 ? 2 : 1);
    }, 0);
    const total = Math.floor(individualTotal * (1 + getTeamupPowerPercent(members)));
    const technologyAdjustment = getTechnologyCombatAdjustment();
    const technologyBonus = members.reduce((sum, member) => {
        const base = getCharacterBaseCombatPower(member);
        return sum + getCharacterTechnologyPower(base, technologyAdjustment) - base;
    }, 0);
    const synergySquads = getTeamupStates(members).filter(state => state.count).map(state => state.definition.name);
    const bondBonus = members.reduce((sum, member) => sum + getBondPowerBonus(member), 0);
    return { basePower, technologyBonus, bondBonus, synergyBonus: total - basePower - technologyBonus - bondBonus, total, synergySquads };
}

// 출격 특성 효과는 이 설정에서 관리합니다. 미정인 특성 보상은 수치화하지 않습니다.
const SORTIE_TRAIT_RULES = {
    combatPowerBonus: 0.05,
    duplicateTraitMultiplier: 1.5
};
const SORTIE_TEAM_LIMITS = { standard: 1, large: 2, story: 3 };

function normalizeTeamLeadership(team) {
    if (!team) return;
    const members = game.characters.filter(character => character.teamId === team.id);
    const memberIds = new Set(members.map(character => Number(character.id)));
    if (!memberIds.has(Number(team.leaderId))) team.leaderId = null;
    if (!memberIds.has(Number(team.deputyId)) || Number(team.deputyId) === Number(team.leaderId)) team.deputyId = null;
    if (team.leaderId !== null) team.leaderId = Number(team.leaderId);
    if (team.deputyId !== null) team.deputyId = Number(team.deputyId);
}

function getTeamLeadershipTraits(team) {
    normalizeTeamLeadership(team);
    const roles = [
        { title: '전대장', id: team?.leaderId },
        { title: '부전대장', id: team?.deputyId }
    ];
    const holders = roles.map(role => {
        const character = game.characters.find(person => Number(person.id) === Number(role.id));
        const profile = character && getCharacterCatalogEntry(character);
        return character && profile ? { ...role, character, traits: getActiveCharacterTraits(character) } : null;
    }).filter(Boolean);
    const traitCounts = new Map();
    holders.forEach(holder => holder.traits.forEach(trait => traitCounts.set(trait, (traitCounts.get(trait) || 0) + 1)));
    return { holders, traitCounts };
}

function getOperationalTeamPower(team) {
    const members = game.characters.filter(character => character.teamId === team.id);
    const base = getTeamCombatPower(members);
    const leadership = getTeamLeadershipTraits(team);
    const leadershipCombatHolders = leadership.traitCounts.get('combat') || 0;
    const hasTeamCombatTrait = members.some(member => getActiveCharacterTraits(member).includes('combat'));
    const combatPowerBonusPercent = hasTeamCombatTrait
        ? SORTIE_TRAIT_RULES.combatPowerBonus * (leadershipCombatHolders > 1 ? SORTIE_TRAIT_RULES.duplicateTraitMultiplier : 1)
        : 0;
    const traitPowerBonus = Math.floor(base.total * combatPowerBonusPercent);
    const activeTraitCounts = new Map(leadership.traitCounts);
    if (hasTeamCombatTrait) activeTraitCounts.set('combat', Math.max(1, leadershipCombatHolders));
    return {
        ...base,
        total: base.total + traitPowerBonus,
        traitPowerBonus,
        combatPowerBonusPercent,
        leadership,
        activeTraitCounts
    };
}

function resolveCharacterBattleOutcome(teams, rollOutcome, { sortie = false } = {}) {
    const teamIds = new Set(teams.map(team => team.id));
    const members = game.characters.filter(member => teamIds.has(member.teamId));
    if (members.some(member => member.id === 135) && Math.random() < 0.2) {
        return sortie && Math.random() < 0.3 ? '대성공' : '성공';
    }
    let outcome = rollOutcome();
    if (outcome === '실패' && members.some(member => member.id === 124)
        && window.confirm('주시윤 - 아라한의 고유 효과로 전투를 한 번 재판정할까요?')) {
        outcome = rollOutcome();
    }
    if (outcome === '실패' && members.some(member => member.id === 126) && !game.horizonBattleUsed
        && window.confirm('호라이즌 - 콜드 케이스의 회차당 1회 성공 효과를 사용할까요?')) {
        game.horizonBattleUsed = true;
        outcome = '성공';
    }
    return outcome;
}

function refundKarinSortieCosts(team, costs, outcome, changes) {
    if (outcome !== '대성공' || team?.leaderId !== 137) return;
    Object.entries(costs).forEach(([resource, amount]) => {
        const before = game.resources[resource];
        changeResource(resource, amount);
        if (game.resources[resource] !== before) changes.push({
            label: '카린 웡 · ' + labelsForSortieResource(resource), amount: game.resources[resource] - before, section: '고유 효과'
        });
    });
}

function getCharacterCombatPower(character, context = {}) {
    const base = getCharacterBaseCombatPower(character);
    if (!base) return 0;
    const squad = getCharacterSquad(character);
    const sameTeamMembers = context.teamMembers || (character.teamId == null
        ? [character]
        : game.characters.filter(person => person.teamId === character.teamId));
    const technologyAdjustment = getTechnologyCombatAdjustment();
    let power = getCharacterTechnologyPower(base, technologyAdjustment) + getBondPowerBonus(character)
        + getCharacterSquadBonus(character, sameTeamMembers);
    if (character.teamId != null) {
        const teamHasYeonhwa = sameTeamMembers.some(person => person.id === 96);
        const isJooShiyoonOrSeoseng = character.id === 2 || character.name.includes('서생');
        if (teamHasYeonhwa && isJooShiyoonOrSeoseng) power = Math.round(power * 1.2);
    }
    const team = character.teamId == null ? null : game.teams.find(entry => entry.id === character.teamId);
    sameTeamMembers.forEach(source => {
        const effect = getCharacterCatalogEntry(source)?.squadPowerEffect;
        if (!effect || source.teamId == null || source.teamId !== character.teamId) return;
        const isLeader = team && Number(team.leaderId) === Number(source.id);
        if (source.id !== character.id) {
            if (effect.soldierMultiplier && hasCharacterUnitType(character, 'soldier')) {
                power = Math.floor(power * effect.soldierMultiplier);
            }
            if (effect.mechanicBonus && hasCharacterUnitType(character, 'mechanic')) power += effect.mechanicBonus;
            power += effect.namedBonuses?.[character.id] || 0;
        }
        if (isLeader && effect.leaderMultiplier) power = Math.floor(power * effect.leaderMultiplier);
        if (isLeader && effect.leaderLowRarityBonus && source.id !== character.id
            && ['N', 'R'].includes(getCharacterRarity(character))) power += effect.leaderLowRarityBonus;
        if (isLeader && effect.leaderLowRarityTeamMultiplier
            && sameTeamMembers.filter(member => member.id !== source.id)
                .every(member => ['N', 'R'].includes(getCharacterRarity(member)))) {
            power = Math.floor(power * effect.leaderLowRarityTeamMultiplier);
        }
    });
    const definition = getCharacterCatalogEntry(character);
    if (context.isMainStoryBoss && definition?.bossCombatMultiplier) {
        power = Math.round(power * definition.bossCombatMultiplier);
    }
    return Math.floor(power * getSidequestPowerMultiplier(character));
}

function getEnemyCombatPowerAgainstTeam(enemyPower, teamId) {
    const teamHasAmyFirstwing = game.characters.some(character =>
        character.teamId === teamId && character.id === 34
    );
    return teamHasAmyFirstwing ? Math.round(enemyPower * 0.9) : enemyPower;
}

function handleCharacterBattleDefeat(teamId, { isMainStory = false } = {}) {
    if (isMainStory) return false;
    const protectedCharacter = game.characters.find(character =>
        character.teamId === teamId
        && character.passiveCharges > 0
        && getCharacterCatalogEntry(character)?.passives?.battleLossProtection
    );
    if (!protectedCharacter) return false;

    const normalHilde = characterCatalog.find(entry => entry.id === 1);
    protectedCharacter.id = normalHilde.id;
    protectedCharacter.name = normalHilde.name;
    protectedCharacter.rarity = normalHilde.rarity;
    protectedCharacter.awakened = false;
    protectedCharacter.awakeningDisabled = true;
    protectedCharacter.passiveCharges = 0;
    protectedCharacter.acquiredTurn = game.turn;
    return true;
}

function getAwakeningState(character) {
    if (character.awakeningDisabled) return null;
    const definition = getCharacterCatalogEntry(character);
    if (!definition?.awakeningFormId) return null;
    const form = characterCatalog.find(entry => entry.id === definition.awakeningFormId);
    if (!form || !isCharacterEpisodeUnlocked(form)) return null;

    const ownedTurns = game.turn - (character.acquiredTurn ?? 1);
    const maxUnlocked = getBondRecord(character.id).maxUnlocked;
    const turnsReady = maxUnlocked || ownedTurns >= 3;
    const informationCost = (game.sidequestHalfAwakenIds || []).includes(getBondIdentity(character))
        ? 100 : maxUnlocked ? 100 : 200;
    const requiredTechnology = form.awakeningTechnology || 3;
    const technologyReady = game.technology.level >= requiredTechnology;
    const informationReady = game.resources.information >= informationCost;
    return {
        form,
        ownedTurns,
        turnsRemaining: maxUnlocked ? 0 : Math.max(0, 3 - ownedTurns),
        informationCost,
        turnsReady,
        technologyReady,
        requiredTechnology,
        informationReady,
        canAwaken: turnsReady && technologyReady && informationReady
    };
}

function awakenCharacter(characterId) {
    const character = game.characters.find(person => person.id === characterId);
    const awakening = character && getAwakeningState(character);
    if (!character || !awakening) return;

    if (!awakening.technologyReady || !awakening.turnsReady) {
        const blockers = [];
        if (!awakening.technologyReady) blockers.push(`세계 기술 T${awakening.requiredTechnology} 필요`);
        if (!awakening.turnsReady) blockers.push(`획득 후 ${awakening.turnsRemaining}턴 필요`);
        showActionToast('각성 조건 미충족', blockers.map(label => ({ label, amount: 0, unit: '' })));
        return;
    }
    if (!awakening.informationReady) {
        showActionToast('각성 불가', [{ label: '정보 부족 · 각성에 정보 ' + awakening.informationCost + '이 필요합니다.', amount: 0, unit: '' }]);
        return;
    }

    const previousId = character.id;
    changeResource('information', -awakening.informationCost);
    unlockExtendedBond(previousId);
    character.awakenedFromId = previousId;
    character.id = awakening.form.id;
    character.name = awakening.form.name;
    character.rarity = awakening.form.rarity;
    character.awakened = true;
    character.nonCombat = Boolean(awakening.form.nonCombat);
    character.acquiredTurn = game.turn;
    character.passiveCharges = awakening.form.passives?.battleLossProtection || 0;
    recordCharacterDiscovery(character);

    const changes = [
        { label: '정보', amount: -awakening.informationCost },
        ...applyCharacterAcquisitionEffects(character)
    ];
    selectedCharacterId = character.id;
    renderCharacters();
    showActionToast(`${getCharacterDisplayName(character)} 각성 완료`, changes);
}

function renderCharacters() {
    const pageView = document.getElementById('page-view');
    const unrecruitedCharacters = characterCatalog.filter(character =>
        !character.awakeningOnly
        &&
        !hasOwnedCharacterIdentity(character.id)
    );
    const recruitableCharacters = unrecruitedCharacters.filter(isRecruitmentCandidate);
    const specialDiscoveryCharacters = unrecruitedCharacters.filter(character =>
        character.enabled === true && (character.specialAcquisitionOnly || character.nonCombat)
    );
    const lockedCharacters = unrecruitedCharacters.filter(character => character.enabled !== true);
    const recruitmentRates = getRecruitmentRates(game.resources.reputation);

    // 선택한 인물의 상세 화면
    if (selectedCharacterId !== null) {
        const character = game.characters.find(
            person => person.id === selectedCharacterId
        );

        if (!character) {
            selectedCharacterId = null;
            renderCharacters();
            return;
        }

        const team = game.teams.find(
            item => item.id === character.teamId
        );
        const catalogEntry = getCharacterCatalogEntry(character);
        const awakening = getAwakeningState(character);

        pageView.innerHTML = `
            <section class="panel">
                <div class="panel-header">
                    <span class="panel-title">인물 상세 정보</span>
                    <span class="panel-subtitle">PERSONNEL DATABASE</span>
                </div>

                <div class="management-content">
                    <button class="secondary-button" data-action="back-characters">
                        ← 인물 목록으로
                    </button>

                    <div class="character-detail">
                        <div class="character-portrait">
                            ◈
                        </div>

                        <div>
                            <div class="detail-label">PERSONNEL NAME</div>
                            <h2>${escapeHTML(getCharacterDisplayName(character))}</h2>
                            <p class="character-rarity">${getCharacterRarity(character)} · 전투력 ${getCharacterCombatPower(character)}${catalogEntry?.awakened ? ' · 각성' : ''}${catalogEntry?.nonCombat ? ' · 비전투 인물' : ''}</p>
                            <p>
                                소속 전대:
                                ${team ? escapeHTML(team.name) : '미편성'}
                            </p>
                            ${getCharacterTraitMarkup(character) ? `<p>분류 및 특성: ${getCharacterTraitMarkup(character)}</p>` : ''}
                        </div>
                    </div>

                    ${renderBondDetails(character)}
                    ${awakening ? `
                        <section class="awakening-panel">
                            <div class="awakening-panel-heading">
                                <span class="team-label">AWAKENING</span>
                                <h3>각성 가능 인물</h3>
                            </div>
                            <p>${escapeHTML(awakening.form.name)}로 각성할 수 있습니다. 세계 기술 T${awakening.requiredTechnology}, ${awakening.turnsRemaining === 0 ? '대기 조건 충족' : '획득 후 3턴 경과'}, 정보 ${awakening.informationCost}이 필요합니다.</p>
                            <div class="awakening-requirements">
                                <span class="${awakening.technologyReady ? 'requirement-met' : ''}">기술 T${awakening.requiredTechnology} ${awakening.technologyReady ? '충족' : '미충족'}</span>
                                <span class="${awakening.turnsReady ? 'requirement-met' : ''}">획득 후 3턴 ${awakening.turnsReady ? '경과' : `남은 턴 ${awakening.turnsRemaining}`}</span>
                                <span class="${awakening.informationReady ? 'requirement-met' : ''}">정보 ${game.resources.information}/${awakening.informationCost}</span>
                            </div>
                            <button type="button" class="primary-button awakening-button" data-action="awaken-character" data-id="${character.id}" ${awakening.canAwaken ? '' : 'disabled'}>
                                ${escapeHTML(awakening.form.name)} 각성 · 정보 ${awakening.informationCost}
                            </button>
                        </section>
                    ` : ''}

                    ${catalogEntry?.passiveDescription ? `
                        <section class="character-passive-panel">
                            <span class="team-label">UNIQUE EFFECT</span>
                            <h3>${catalogEntry.awakened ? '각성 고유 효과' : '고유 효과'}</h3>
                            <p>${escapeHTML(catalogEntry.passiveDescription)}</p>
                        </section>
                    ` : `
                        <div class="detail-notice">
                            현재 등록된 인물의 기본 정보입니다.
                        </div>
                    `}
                </div>
            </section>
        `;

        return;
    }

    pageView.innerHTML = `
        <section class="panel">
            <div class="panel-header">
                <span class="panel-title">관할 인물 목록</span>
                <span class="panel-subtitle">
                    PERSONNEL : ${game.characters.length}
                </span>
            </div>

            <div class="management-content">
                <p class="management-description">
                    현재 관리자의 지휘 및 관할 아래에 있는 인물들입니다.
                </p>
                ${renderDesignatedRecruitment()}

                <div class="character-grid">
                    ${game.characters.map(character => {
                        const team = game.teams.find(
                            item => item.id === character.teamId
                        );
                        const catalogEntry = characterCatalog.find(
                            entry => entry.id === character.id
                        );

                        return `
                            <button
                                class="character-card"
                                data-action="view-character"
                                data-id="${character.id}">

                                <div class="character-card-icon rarity-icon rarity-${getCharacterRarity(character).toLowerCase()}">${getCharacterRarity(character)}</div>

                                <div class="character-card-info">
                                    <strong>${escapeHTML(getCharacterDisplayName(character))}</strong>
                                    <span>
                                        ${getCharacterRarity(character)} · 전투력 ${getCharacterCombatPower(character)} · ${team
                                            ? escapeHTML(team.name)
                                            : '소속 전대 없음'}
                                        ${getCharacterTraitMarkup(character) ? `<br>특성 · ${getCharacterTraitMarkup(character)}` : ''}
                                    </span>
                                </div>

                                <span class="character-card-arrow">→</span>
                            </button>
                        `;
                    }).join('')}
                </div>

                <div class="management-section">
                    <div class="panel-header">
                        <span class="panel-title">영입 후보</span>
                        <span class="panel-subtitle">AVAILABLE : ${recruitableCharacters.length} · SPECIAL : ${specialDiscoveryCharacters.length} · LOCKED : ${lockedCharacters.length}</span>
                    </div>
                    <p class="management-description">
                        현재 관리자의 관할에 없는 인물들입니다. 영입 시 확률에 따라 인물을 영입할 수 있습니다.
                    </p>
                    <p class="recruitment-rate-line">
                        현재 등급 확률 · N ${recruitmentRates.N}% / R ${recruitmentRates.R}% / SR ${recruitmentRates.SR}% / SSR ${recruitmentRates.SSR}% / UR ${recruitmentRates.UR}%<br>

                    </p>
                    ${unrecruitedCharacters.length
                        ? `<div class="character-grid">${unrecruitedCharacters.map(character => {
                            if (character.enabled !== true) {
                                return `<div class="character-card character-card-locked" aria-disabled="true">
                                    <div class="character-card-icon">?</div>
                                    <div class="character-card-info"><strong>???</strong><span>비활성화</span></div>
                                </div>`;
                            }

                            if (character.concealUntilAcquired) {
                                return `<div class="character-card character-card-locked" aria-disabled="true">
                                    <div class="character-card-icon">?</div>
                                    <div class="character-card-info"><strong>???</strong><span>미확인 인물</span></div>
                                </div>`;
                            }

                            return `<div class="character-card character-card-unavailable">
                                <div class="character-card-icon rarity-icon rarity-${character.rarity.toLowerCase()}">${character.rarity}</div>
                                <div class="character-card-info"><strong>${escapeHTML(character.name)}</strong><span>${character.specialAcquisition ? `${Math.round(character.specialAcquisition.chance * 100)}% 특수 탐사 · ${escapeHTML(getWorldMapLocation(character.specialAcquisition.region).name)}` : character.nonCombat ? '특수 탐사 · 비전투 인물' : `${character.rarity} · 영입 대기`}</span></div>
                            </div>`;
                        }).join('')}</div>`
                        : '<div class="empty-state"><p>현재 영입 가능한 인물이 없습니다.</p></div>'}
                </div>
            </div>
        </section>
    `;
}

// ========================================
// 작전 기록
// ========================================

function renderOperations() {
    const pageView = document.getElementById('page-view');
    game.operationRecords.forEach(record => {
        if (record.eventOperation || record.fixedEvent) record.unread = false;
    });
    updateOperationsNotification();
    const records = [...game.operationRecords].sort(
        (first, second) =>
            Number(Boolean(second.fixedEvent && second.unresolved)) - Number(Boolean(first.fixedEvent && first.unresolved))
            || Number(Boolean(second.activeOperation)) - Number(Boolean(first.activeOperation))
    );

    pageView.innerHTML = `
        <section class="panel">
            <div class="panel-header">
                <span class="panel-title">출격 기록</span>
                <span class="panel-subtitle">
                    OPERATION LOG : ${game.operationRecords.length}
                </span>
            </div>

            <div class="management-content">
                ${
                    records.length === 0
                    ? `
                        <div class="empty-state">
                            <div class="empty-state-icon">▤</div>
                            <h3>등록된 작전 기록이 없습니다.</h3>
                            <p>
                                출격을 진행하면 작전 결과가 이곳에 기록됩니다.
                            </p>
                        </div>
                    `
                    : `
                        <div class="record-list">
                            ${records.map(record => `
                                <div class="record-card ${record.activeOperation ? 'active-operation-record' : ''} ${record.fixedEvent && record.unresolved ? 'fixed-event-record' : ''}">
                                    <div class="record-card-top">
                                        <strong>${(record.eventOperation || record.fixedEvent) && record.unread ? '<span class="operation-record-dot" aria-label="미확인"></span>' : ''}${escapeHTML(record.name)}</strong>
                                        <span>${escapeHTML(record.result)}</span>
                                    </div>

                                    ${record.fixedEvent ? '<span class="fixed-event-tag">FIXED EVENT</span>' : ''}

                                    <p>${escapeHTML(record.description)}${record.activeOperation ? `<br>남은 기간 ${Math.max(0, record.expiresTurn - game.turn)}턴` : ''}</p>

                                    <div class="record-meta">
                                        EPISODE ${record.episode}
                                        · TURN ${record.turn}
                                    </div>
                                    ${record.activeOperation ? `<button type="button" class="primary-button active-operation-button" data-action="prepare-active-operation" data-operation-id="${escapeHTML(record.id)}">출격 전대 편성</button>` : ''}
                                    ${record.fixedEvent && record.unresolved ? `<button type="button" class="primary-button fixed-event-button" data-fixed-event-id="${escapeHTML(record.eventId)}">교전 시작</button>` : ''}
                                </div>
                            `).join('')}
                        </div>
                    `
                }
            </div>
        </section>
    `;

    pageView.querySelectorAll('[data-fixed-event-id]').forEach(button => {
        button.addEventListener('click', () => {
            if (!resumeFixedEvent(button.dataset.fixedEventId, { navigateToDashboard: true })) {
                showActionToast('이벤트를 열 수 없습니다', [
                    { label: '미해결 고정 이벤트 기록을 찾지 못했습니다.', amount: 0, unit: '' }
                ]);
            }
        });
    });
}


// ========================================
// 출격 작전 선택
// ========================================

function renderSortie() {
    const pageView = document.getElementById('page-view');
    const assignedTeams = game.teams.filter(team =>
        game.characters.some(character => character.teamId === team.id)
    );
    pageView.innerHTML = `
        <section class="panel">
            <div class="panel-header">
                <span class="panel-title">작전 유형 선택</span>
                <span class="panel-subtitle">SORTIE OPERATIONS</span>
            </div>

            <div class="management-content">
                <p class="management-description">작전은 1턴을 소모합니다. 난이도별 요구 전투력을 충족해야 하며, 일반 출격은 전대 하나로 진행합니다.</p>

                <section class="sortie-team-picker">
                    <div class="sortie-team-picker-heading">
                        <strong>출격 전대 선택</strong>
                        <span id="sortie-selected-team-summary">선택 0 / 1 · 전투력 0</span>
                    </div>
                    ${assignedTeams.length
                        ? `<div class="sortie-team-options">${assignedTeams.map(team => {
                            const members = game.characters.filter(person => person.teamId === team.id);
                            const powerDetails = getOperationalTeamPower(team);
                            const power = powerDetails.total;
                            const leadership = powerDetails.leadership;
                            const leaderNames = leadership.holders.map(holder => `${holder.title} ${getCharacterDisplayName(holder.character)}`).join(' · ') || '직책 미지정';
                            const activeTraits = [...powerDetails.activeTraitCounts.entries()].map(([trait, count]) => `${characterTraitLabels[trait] || trait}${count > 1 ? ' ×1.5' : ''}`).join(' · ') || '활성 특성 없음';
                            return `<label class="sortie-team-option">
                                <input type="checkbox" data-sortie-team value="${team.id}">
                                <span><strong>${escapeHTML(team.name)}</strong><small>${escapeHTML(leaderNames)}<br>활성 특성 ${escapeHTML(activeTraits)}<br>전투력 ${power}</small></span>
                            </label>`;
                        }).join('')}</div>`
                        : '<p class="empty-state compact">편성된 전대가 없습니다. 조직 관리에서 전대를 편성하세요.</p>'}
                </section>

                <div class="sortie-grid">
                    <article class="sortie-card">
                        <div class="sortie-card-heading">
                            <span class="sortie-index">01</span>
                            <div>
                                <span class="team-label">RESOURCE EXPEDITION</span>
                                <h3>다이브</h3>
                            </div>
                        </div>
                        <p>이계 자원을 회수하고 소량의 정보를 확보합니다.</p>
                        <label class="sortie-difficulty-picker">다이브 심도
                            <select data-sortie-difficulty="dive">
                                ${operationDifficultyLevels.map(level => `<option value="${level.level}">심도 ${level.level} · ${level.multiplier.toFixed(1)}배 · 권장 전투력 ${level.requiredPower}</option>`).join('')}
                            </select>
                        </label>
                        <div class="sortie-changes">
                            <span>자금 <strong class="negative" data-sortie-preview="funds" data-base-amount="-30">-30</strong></span>
                            <span>이터니움 <strong class="positive" data-sortie-preview="eternium" data-base-amount="50">+50</strong></span>
                            <span>정보 <strong class="positive" data-sortie-preview="information" data-base-amount="10">+10</strong></span>
                        </div>
                        <button type="button" class="primary-button" data-action="execute-sortie" data-sortie-type="dive">
                            다이브 출격
                        </button>
                    </article>

                    <article class="sortie-card">
                        <div class="sortie-card-heading">
                            <span class="sortie-index">02</span>
                            <div>
                                <span class="team-label">CONTRACT OPERATION</span>
                                <h3>의뢰</h3>
                            </div>
                        </div>
                        <p>의뢰를 수행해 자금과 평판을 확보합니다.</p>
                        <label class="sortie-difficulty-picker">의뢰 등급
                            <select data-sortie-difficulty="commission">
                                ${operationDifficultyLevels.map(level => `<option value="${level.rank}">${level.rank}급 · ${level.multiplier.toFixed(1)}배 · 권장 전투력 ${level.requiredPower}</option>`).join('')}
                            </select>
                        </label>
                        <div class="sortie-changes">
                            <span>이터니움 <strong class="negative" data-sortie-preview="eternium" data-base-amount="-30">-30</strong></span>
                            <span>자금 <strong class="positive" data-sortie-preview="funds" data-base-amount="60">+60</strong></span>
                            <span>평판 <strong class="positive" data-sortie-preview="reputation" data-base-amount="20">+20</strong></span>
                        </div>
                        <button type="button" class="primary-button" data-action="execute-sortie" data-sortie-type="commission">
                            의뢰 출격
                        </button>
                    </article>

                    <article class="sortie-card">
                        <div class="sortie-card-heading">
                            <span class="sortie-index">03</span>
                            <div>
                                <span class="team-label">DEFENSE OPERATION</span>
                                <h3>방호 작전</h3>
                            </div>
                        </div>
                        <p>방어 임무를 수행해 큰 평판을 얻습니다.</p>
                        <label class="sortie-difficulty-picker">방호 등급
                            <select data-sortie-difficulty="defense">
                                ${operationDifficultyLevels.map(level => `<option value="${level.rank}">${level.rank}급 · ${level.multiplier.toFixed(1)}배 · 권장 전투력 ${level.requiredPower}</option>`).join('')}
                            </select>
                        </label>
                        <div class="sortie-changes">
                            <span>자금 <strong class="negative" data-sortie-preview="funds" data-base-amount="-15">-15</strong></span>
                            <span>이터니움 <strong class="negative" data-sortie-preview="eternium" data-base-amount="-15">-15</strong></span>
                            <span>평판 <strong class="positive" data-sortie-preview="reputation" data-base-amount="70">+70</strong></span>
                        </div>
                        <button type="button" class="primary-button" data-action="execute-sortie" data-sortie-type="defense">
                            방호 작전 출격
                        </button>
                    </article>
                    ${game.discoveredDiveSites.map((site, index) => `
                        <article class="sortie-card discovered-sortie-card">
                            <div class="sortie-card-heading">
                                <span class="sortie-index">${String(index + 4).padStart(2, '0')}</span>
                                <div>
                                    <span class="team-label">DISCOVERED DIVE SITE</span>
                                    <h3>${escapeHTML(site.name)}</h3>
                                </div>
                            </div>
                            <p>탐색 중 발견한 추가 다이브 작전입니다.</p>
                            <label class="sortie-difficulty-picker">다이브 심도
                                <select data-sortie-difficulty="discovered-dive-${escapeHTML(site.id)}">
                                    ${operationDifficultyLevels.map(level => `<option value="${level.level}">심도 ${level.level} · ${level.multiplier.toFixed(1)}배 · 권장 전투력 ${level.requiredPower}</option>`).join('')}
                                </select>
                            </label>
                            <div class="sortie-changes">
                                <span>자금 <strong class="negative" data-sortie-preview="funds" data-base-amount="-30">-30</strong></span>
                                ${Object.entries(site.rewards).map(([resource, amount]) => `
                                    <span>${{ eternium: '이터니움', information: '정보', funds: '자금' }[resource]} <strong class="positive" data-sortie-preview="${resource}" data-base-amount="${amount}">+${amount}</strong></span>
                                `).join('')}
                            </div>
                            <button type="button" class="primary-button" data-action="execute-sortie" data-sortie-type="discovered-dive" data-site-id="${escapeHTML(site.id)}">
                                ${escapeHTML(site.name)} 출격
                            </button>
                        </article>
                    `).join('')}
                    ${game.operationRecords.filter(operation => operation.activeOperation).map((operation, index) => `
                        <article class="sortie-card event-operation-card ${game.selectedActiveOperationId === operation.id ? 'selected-event-operation' : ''}">
                            <div class="sortie-card-heading">
                                <span class="sortie-index">${String(index + 4 + game.discoveredDiveSites.length).padStart(2, '0')}</span>
                                <div>
                                    <span class="team-label">TIME-LIMITED OPERATION</span>
                                    <h3>${escapeHTML(operation.operationType === 'dive' ? `다이브 · 심도 ${operation.difficultyLevel}` : `의뢰 · ${operation.difficultyRank}급`)}</h3>
                                </div>
                            </div>
                            <p>작전 기록에서 접수된 기간 한정 출격 기회입니다. 남은 기간 ${Math.max(0, operation.expiresTurn - game.turn)}턴</p>
                            <div class="sortie-changes">
                                <span>권장 전투력 <strong>${operationDifficultyLevels.find(level => level.level === operation.difficultyLevel)?.requiredPower ?? operation.requiredPower}</strong></span>
                                <span>자원 배율 <strong>${(operationDifficultyLevels.find(level => level.level === operation.difficultyLevel)?.multiplier ?? operation.multiplier).toFixed(1)}배</strong></span>
                            </div>
                            <button type="button" class="primary-button" data-action="execute-active-operation" data-operation-id="${escapeHTML(operation.id)}">
                                발생중인 출격 작전 수행
                            </button>
                        </article>
                    `).join('')}
                </div>
            </div>
        </section>
    `;
    pageView.insertAdjacentHTML('beforeend', renderSidequestList());
    pageView.querySelectorAll('[data-sidequest-open]').forEach(button => {
        button.addEventListener('click', () => renderSidequestDetail(button.dataset.sidequestOpen));
    });
}


// ========================================
// 정보
// ========================================

let informationRateRegion = 'random';

function getRegionalRecruitmentCandidates(regionId, fixedChanceIds = new Set()) {
    const candidates = characterCatalog.filter(character =>
        (regionId === 'random' ? isRandomRecruitmentCandidate(character) : isRecruitmentCandidate(character))
        && !hasOwnedCharacterIdentity(character.id)
    );
    const boostedSpecialTargets = game.recruitmentBoostItems
        .filter(item => item.region === regionId && item.targetId !== null)
        .map(item => characterCatalog.find(character => character.id === item.targetId))
        .filter(character => character && character.specialAcquisitionOnly
            && !hasOwnedCharacterIdentity(character.id));
    return [...candidates, ...boostedSpecialTargets].filter(character => !fixedChanceIds.has(character.id));
}

function renderRecruitmentRateDetails(regionId) {
    const fixed = getSidequestFixedRecruitCandidates(regionId);
    const candidates = getRegionalRecruitmentCandidates(regionId, new Set(fixed.map(entry => entry.character.id)));
    const rates = getSidequestAdjustedRecruitmentRates(getRecruitmentRates(game.resources.reputation), regionId);
    const rarities = ['N', 'R', 'SR', 'SSR', 'UR'];
    // 실제 등급 추첨에서 후보가 없는 등급은 제외하고 남은 가중치를 정규화합니다.
    const available = rarities.filter(rarity => rates[rarity] > 0 &&
        (candidates.some(character => character.rarity === rarity) || genericRecruitPool[rarity]?.length));
    const total = available.reduce((sum, rarity) => sum + rates[rarity], 0);
    const special = getAvailableSpecialAcquisitionCharacters(regionId)
        .filter(character => !fixed.some(entry => entry.character.id === character.id))
        .reduce((sum, character) => sum + character.specialAcquisition.chance * 100, 0);
    const fixedChance = fixed.reduce((sum, entry) => sum + entry.chance * 100, 0);
    const formatRate = value => Number(value.toFixed(2)).toString();
    return `
        <div class="recruitment-rate-summary">
            ${rarities.map(rarity => {
                const rate = total && available.includes(rarity) ? rates[rarity] / total * 100 : 0;
                return `<div class="recruitment-rate-cell">
                    <span class="rarity-${rarity.toLowerCase()}">${rarity}</span>
                    <strong>${formatRate(rate)}%</strong>
                    <div class="recruitment-rate-track"><i style="width:${rate}%"></i></div>
                </div>`;
            }).join('')}
        </div>
        <p class="meta-muted">일반 등급 추첨 기준입니다. 지정·특수 인물 판정은 등급 추첨 전에 별도로 적용됩니다.</p>
        ${fixedChance || special ? `<p class="meta-muted">지정 인물 판정 합계 ${formatRate(fixedChance)}% · 특수 인물 판정 합계 ${formatRate(special)}%</p>` : ''}
    `;
}

function renderInformation() {
    const pageView = document.getElementById('page-view');
    const boostItemsMarkup = game.recruitmentBoostItems.length
        ? `
            <div class="management-section">
                <div class="panel-header">
                    <span class="panel-title">인재 영입 정보</span>
                    <span class="panel-subtitle">RATE-UP ITEMS : ${game.recruitmentBoostItems.length}</span>
                </div>
                <div class="record-list">
                    ${game.recruitmentBoostItems.map(item => {
                        const location = getWorldMapLocation(item.region);
                        const targetDefinition = characterCatalog.find(character => character.id === item.targetId);
                        const targetIsConcealed = targetDefinition?.concealUntilAcquired
                            && !hasOwnedCharacterIdentity(targetDefinition.id);
                        return `
                            <div class="record-card">
                                <div class="record-card-top">
                                    <strong>${targetIsConcealed ? '???' : escapeHTML(item.targetName || '지역 인재 영입 정보')}</strong>
                                    <span>70% RATE-UP</span>
                                </div>
                                <p>${escapeHTML(location.name)}에서 영입할 때 ${targetIsConcealed ? '미확인 인물' : `${item.targetRarity} 등급 대상`}의 등장 확률을 높입니다.</p>
                            </div>
                        `;
                    }).join('')}
                </div>
            </div>
        `
        : '';

    pageView.innerHTML = `
        <section class="panel">
            <div class="panel-header">
                <span class="panel-title">확보 정보</span>
                <span class="panel-subtitle">
                    INTELLIGENCE DATABASE : ${game.intelligence.length}
                </span>
            </div>

            <div class="management-content">
                <section class="management-section recruitment-rate-panel">
                    <div class="panel-header">
                        <span class="panel-title">확률 증가</span>
                        <span class="panel-subtitle">RECRUITMENT RATES</span>
                    </div>
                    <p class="meta-muted">현재 평판 ${game.resources.reputation} · 평판에 따른 등급 확률을 확인합니다.</p>
                    <label class="recruitment-rate-region">영입 지역
                        <select data-recruitment-rate-region>
                            ${worldMapLocations.map(location => `<option value="${location.id}" ${location.id === informationRateRegion ? 'selected' : ''}>${escapeHTML(location.name)}</option>`).join('')}
                        </select>
                    </label>
                    <div data-recruitment-rate-details>${renderRecruitmentRateDetails(informationRateRegion)}</div>
                </section>
                ${boostItemsMarkup}
                ${
                    game.intelligence.length === 0
                    ? `
                        <div class="empty-state">
                            <div class="empty-state-icon">⌕</div>
                            <h3>확보된 정보가 없습니다.</h3>
                            <p>
                                정보 수집 및 사건 조사를 통해 확보한 정보가 이곳에 등록됩니다.
                            </p>
                        </div>
                    `
                    : `
                        <div class="record-list">
                            ${game.intelligence.map(info => `
                                <div class="record-card">
                                    <div class="record-card-top">
                                        <strong>${escapeHTML(info.title)}</strong>
                                        <span>${escapeHTML(info.category)}</span>
                                    </div>

                                    <p>${escapeHTML(info.description)}</p>

                                    <div class="record-meta">
                                        ${escapeHTML(info.date || '등록 정보')}
                                    </div>
                                </div>
                            `).join('')}
                        </div>
                    `
                }
            </div>
        </section>
    `;
    pageView.querySelector('[data-recruitment-rate-region]')?.addEventListener('change', event => {
        informationRateRegion = event.target.value;
        const details = pageView.querySelector('[data-recruitment-rate-details]');
        if (details) details.innerHTML = renderRecruitmentRateDetails(informationRateRegion);
    });
}


// ========================================
// 기술해금
// ========================================

const technologyRequirements = {
    2: 5,
    3: 15,
    4: 45,
    5: 70
};

const technologyInformationCosts = {
    2: 100,
    3: 200,
    4: 300,
    5: 400
};


function renderTechnology() {
    const pageView = document.getElementById('page-view');
    const technology = game.technology;
    const research = technology.research;
    const nextLevel = technology.level + 1;
    const currentCausality = game.resources.causality;
    const nextRequiredCausality = technologyRequirements[nextLevel];
    const nextRequiredInformation = technologyInformationCosts[nextLevel];
    const minimumNextCausality = nextRequiredCausality === undefined
        ? 0
        : Math.max(0, nextRequiredCausality - 5);
    const tierRows = Array.from({ length: 5 }, (_, index) => {
        const tier = index + 1;
        const requiredCausality = technologyRequirements[tier];
        const isUnlocked = tier <= technology.level;
        const isResearching = research?.targetLevel === tier;
        const combatBonus = technologyCombatBonuses[tier];
        const isAvailable = tier === nextLevel
            && requiredCausality !== undefined
            && currentCausality >= Math.max(0, requiredCausality - 5);
        const hasCausalityRisk = isAvailable && currentCausality < requiredCausality;
        const status = isUnlocked
            ? '해금 완료'
            : isResearching
                ? '연구 중'
                : hasCausalityRisk
                    ? '붕괴 위험'
                : isAvailable
                    ? '해금 가능'
                    : tier === nextLevel
                        ? '인과율 부족'
                        : '잠김';
        const statusClass = isUnlocked
            ? 'unlocked'
            : isResearching
                ? 'researching'
                : hasCausalityRisk
                    ? 'risky'
                : isAvailable
                    ? 'available'
                    : 'locked';

        return `
            <div class="technology-tier-card ${statusClass}">
                <div class="technology-tier-main">
                    <strong>T${tier}</strong>
                    <span>${requiredCausality === undefined
                        ? '요구 인과율 없음 · 정보 소모 없음'
                        : `인과율 ${requiredCausality}% · 정보 ${technologyInformationCosts[tier]}`}<br>
                        ${combatBonus
                            ? `전투력 +${combatBonus.flat} · 순수 전투력 ×${combatBonus.pureMultiplier.toFixed(1)} 누적`
                            : '전투 보정 없음'}</span>
                </div>
                <span class="technology-tier-status">${status}</span>
            </div>
        `;
    }).join('');

    pageView.innerHTML = `
        <section class="panel">
            <div class="panel-header">
                <span class="panel-title">기술해금</span>
                <span class="panel-subtitle">WORLD TECHNOLOGY DEVELOPMENT</span>
            </div>

            <div class="management-content">
                <div class="technology-notice">
                    <div class="technology-notice-label">TECHNOLOGY DIRECTIVE</div>
                    <p>
                        세계의 테크 수준을 올리는 기술 지식을 전파합니다.
                        시작 후 다른 행동으로 턴을 3회 진행하면 자동으로 해금됩니다.
                        연구 중에도 다른 관리자 행동을 할 수 있습니다. 전투력 보정은 해금한 티어별로 합산 적용됩니다.
                    </p>
                </div>

                <div class="technology-status-card">
                    <div>
                        <span class="technology-status-label">CURRENT WORLD TECH LEVEL</span>
                        <strong class="technology-current-level">T${technology.level}</strong>
                    </div>
                    <div class="technology-status-side">
                        <span>인과율</span>
                        <strong>${game.resources.causality}%</strong>
                    </div>
                </div>

                <section class="technology-tier-section">
                    <div class="form-section-title">티어별 요구 인과율</div>
                    <div class="technology-tier-list">
                        ${tierRows}
                    </div>
                </section>

                ${research ? `
                    <div class="research-progress-card">
                        <div class="research-progress-heading">
                            <div>
                                <span class="technology-status-label">RESEARCH IN PROGRESS</span>
                                <h3>T${research.targetLevel} 기술 전파</h3>
                            </div>
                            <span class="research-turn-count">
                                ${research.progressTurns} / 3 TURN
                            </span>
                        </div>

                        <div class="research-progress-bg">
                            <div
                                class="research-progress-bar"
                                style="width: ${(research.progressTurns / 3) * 100}%">
                            </div>
                        </div>

                        <p class="research-progress-description">
                            다른 행동으로 턴이 진행될 때마다 연구가 자동으로 진행됩니다.
                            남은 턴: ${3 - research.progressTurns}턴
                        </p>
                    </div>
                ` : `
                    <div class="technology-next-card">
                        ${
                            technology.level >= 5
                            ? `
                                <div class="empty-state compact">
                                    <h3>현재 기술해금의 최고 단계입니다.</h3>
                                    <p>추가 기술 단계는 추후 업데이트 예정입니다.</p>
                                </div>
                            `
                            : `
                                <div class="technology-next-heading">
                                    <div>
                                        <span class="technology-status-label">NEXT TECHNOLOGY</span>
                                        <h3>T${nextLevel} 기술해금</h3>
                                    </div>
                                    <span class="technology-requirement">
                                        필요 인과율 ${technologyRequirements[nextLevel]}%
                                    </span>
                                </div>

                                <p class="technology-next-description">
                                    현재 인과율 ${currentCausality}% / 요구 ${technologyRequirements[nextLevel]}%,
                                    정보 ${game.resources.information} / 필요 ${nextRequiredInformation}입니다.
                                    최소 ${minimumNextCausality}%부터 연구를 시작할 수 있습니다.
                                </p>

                                ${currentCausality < minimumNextCausality ? `
                                    <p class="technology-risk-note">
                                        연구를 시작하려면 인과율이 최소 ${minimumNextCausality}% 필요합니다.
                                    </p>
                                ` : currentCausality < technologyRequirements[nextLevel] ? `
                                    <p class="technology-risk-note">
                                        인과율이 요구치보다 ${technologyRequirements[nextLevel] - currentCausality}% 낮아
                                        연구 시작 시 붕괴율이 5% 증가합니다.
                                    </p>
                                ` : ''}

                                ${game.resources.information < nextRequiredInformation ? `
                                    <p class="technology-risk-note">
                                        연구를 시작하려면 정보가 ${nextRequiredInformation - game.resources.information} 더 필요합니다.
                                    </p>
                                ` : ''}

                                <button
                                    type="button"
                                    class="primary-button"
                                    ${currentCausality < minimumNextCausality || game.resources.information < nextRequiredInformation ? 'disabled' : ''}
                                    data-action="start-tech-research">
                                    기술해금 시작
                                </button>
                            `
                        }
                    </div>
                `}
            </div>
        </section>
    `;
}


// ========================================
// 기술해금 처리
// ========================================

function startTechnologyResearch() {
    const technology = game.technology;

    if (technology.research) {
        showActionToast('연구 진행 불가', [
            { label: '이미 진행 중인 연구가 있습니다.', amount: 0, unit: '' }
        ]);
        return;
    }

    if (technology.level >= 5) {
        showActionToast('연구 진행 불가', [
            { label: '현재 기술해금의 최고 단계입니다.', amount: 0, unit: '' }
        ]);
        return;
    }

    const targetLevel = technology.level + 1;
    const requiredCausality = technologyRequirements[targetLevel];
    const requiredInformation = technologyInformationCosts[targetLevel];
    const currentCausality = game.resources.causality;
    const minimumCausality = Math.max(0, requiredCausality - 5);
    const blockers = [];

    if (currentCausality < minimumCausality) {
        blockers.push({
            label: `인과율 부족 · 최소 ${minimumCausality}% / 현재 ${currentCausality}%`,
            amount: 0,
            unit: ''
        });
    }

    if (game.resources.information < requiredInformation) {
        blockers.push({
            label: `정보 부족 · 필요 ${requiredInformation} / 보유 ${game.resources.information}`,
            amount: 0,
            unit: ''
        });
    }

    if (blockers.length > 0) {
        showActionToast('연구 시작 불가', blockers);
        return;
    }

    const collapseIncrease = currentCausality < requiredCausality ? 5 : 0;
    const changes = [
        { label: '기술해금', amount: targetLevel, unit: '단계' },
        { label: '정보', amount: -requiredInformation },
        { label: '턴 진행', amount: 1, unit: '턴' }
    ];

    if (collapseIncrease > 0) {
        changes.push({ label: '붕괴율', amount: collapseIncrease, unit: '%' });
    }

    showTurnConfirm('기술해금 시작', changes, () => {
        batchConfirmedEvents(() => {
            changeResource('information', -requiredInformation);

            technology.research = {
                targetLevel,
                progressTurns: 0
            };

            if (collapseIncrease > 0) {
                changeCollapse(collapseIncrease);
            }

            advanceGameTurn({ progressResearch: false });
        });
        navigateTo('dashboard', { replaceHistory: true });

        showTurnActionResult('기술해금 시작', changes, null);
    }, '기술 지식을 전파해 세계의 테크 수준을 높입니다. 시작 후 다른 행동으로 턴을 3회 진행하면 자동으로 해금됩니다.');
}

// ========================================
// 조직 관리
// ========================================

// 현재 편집 중인 전대 ID (null이면 신규 생성 모드)
let editingTeamId = null;
let showCreateTeamForm = false;


function renderOrganization() {
    const pageView = document.getElementById('page-view');

    const editingTeam = editingTeamId !== null
        ? game.teams.find(team => team.id === editingTeamId)
        : null;

    // 편집 대상 전대가 사라졌다면 편집 모드를 종료
    if (editingTeamId !== null && !editingTeam) {
        editingTeamId = null;
    }

    const showForm = showCreateTeamForm || editingTeamId !== null;

    pageView.innerHTML = `
        <section class="panel">
            <div class="panel-header">
                <span class="panel-title">전대 관리</span>
                <span class="panel-subtitle">
                    ORGANIZATION : ${game.teams.length}
                </span>
            </div>

            <div class="management-content">
                <p class="management-description">
                    관할 인물들을 전대로 편성하고 기존 전대의 구성원을 재편성할 수 있습니다.
                </p>

                <div class="organization-toolbar">
                    <button
                        type="button"
                        class="primary-button"
                        data-action="open-team-create"
                        ${showForm ? 'disabled' : ''}>
                        + 신규 전대 생성
                    </button>
                </div>

                ${showForm ? `
                    <form id="team-edit-form" class="team-create-form">

                        <div class="form-section-title">
                            ${editingTeam ? '전대 편성 수정' : '신규 전대 생성'}
                        </div>

                        <input
                            type="text"
                            id="team-name"
                            placeholder="전대 이름을 입력하세요."
                            maxlength="20"
                            value="${editingTeam ? escapeHTML(editingTeam.name) : ''}"
                            required
                        >

                        <div class="form-section-title">
                            전대 구성원 선택
                        </div>

                        <p class="management-description">
                            체크한 인물은 이 전대에 소속됩니다.
                            다른 전대 소속 인물을 선택하면 자동으로 이 전대로 이동합니다.
                            기존 구성원의 체크를 해제하면 미편성 상태가 됩니다. 기본 최대 5명이며, 류드밀라 - 크레스니크가 전대장이면 7명까지 편성할 수 있습니다.
                        </p>

                        <div class="member-select-list">
                            ${game.characters.filter(character => !getCharacterCatalogEntry(character)?.nonCombat).map(character => {
                                const currentTeam = game.teams.find(
                                    team => team.id === character.teamId
                                );

                                const isSelected = editingTeam
                                    ? character.teamId === editingTeam.id
                                    : false;

                                return `
                                    <label class="member-select-item">
                                        <input
                                            type="checkbox"
                                            name="team-member"
                                            value="${character.id}"
                                            ${isSelected ? 'checked' : ''}
                                        >

                                        <span>${escapeHTML(getCharacterDisplayName(character))}</span>

                                        <small>
                    ${getCharacterRarity(character)} · 전투력 ${getCharacterCombatPower(character)}${getCharacterTeamupNames(character).length ? ` · ${escapeHTML(getCharacterTeamupNames(character).join(' / '))}` : ''}<br>
                                            특성: ${escapeHTML(getCharacterTraitText(character) || '없음')}<br>
                                            ${currentTeam
                                                ? `현재 소속: ${escapeHTML(currentTeam.name)}`
                                                : '미편성'}
                                        </small>
                                    </label>
                                `;
                            }).join('')}
                        </div>

                        <div class="team-role-fields">
                            <label>전대장
                                <select name="team-leader">
                                    <option value="">지정 안 함</option>
                                    ${game.characters.filter(character => !getCharacterCatalogEntry(character)?.nonCombat).map(character => `
                                        <option value="${character.id}" ${Number(editingTeam?.leaderId) === Number(character.id) ? 'selected' : ''}>${escapeHTML(getCharacterDisplayName(character))}</option>
                                    `).join('')}
                                </select>
                            </label>
                            <label>부전대장
                                <select name="team-deputy">
                                    <option value="">지정 안 함</option>
                                    ${game.characters.filter(character => !getCharacterCatalogEntry(character)?.nonCombat).map(character => `
                                        <option value="${character.id}" ${Number(editingTeam?.deputyId) === Number(character.id) ? 'selected' : ''}>${escapeHTML(getCharacterDisplayName(character))}</option>
                                    `).join('')}
                                </select>
                            </label>
                            <p class="muted-text">직책은 선택한 전대원 중에서 지정해야 합니다. 직책을 지정하지 않으면 해당 직책은 적용되지 않습니다. 직책에 지정된 캐릭터의 특성이 출격의 추가보상에 적용됩니다.</p>
                        </div>

                        <div class="organization-form-actions">
                            <button type="submit" class="primary-button">
                                ${editingTeam ? '편성 저장' : '전대 생성'}
                            </button>

                            <button
                                type="button"
                                class="secondary-button"
                                data-action="cancel-team-edit">
                                취소
                            </button>
                        </div>
                    </form>
                ` : ''}

                <div class="team-list-section">
                    <div class="form-section-title">
                        편성된 전대
                    </div>

                    ${
                        game.teams.length === 0
                        ? `
                            <div class="empty-state compact">
                                <p>아직 생성된 전대가 없습니다.</p>
                            </div>
                        `
                        : `
                            <div class="team-list">
                                ${game.teams.map(team => {
                                    const members = game.characters.filter(
                                        person => person.teamId === team.id
                                    );
                                    const power = getOperationalTeamPower(team);
                                    const activeTraitText = [...power.activeTraitCounts.entries()]
                                        .map(([trait, count]) => `${characterTraitLabels[trait] || trait}${count > 1 ? ' ×1.5' : ''}`)
                                        .join(' · ') || '활성 특성 없음';

                                    return `
                                        <div class="team-card">
                                            <div class="team-card-header">
                                                <div>
                                                    <span class="team-label">SQUAD</span>
                                                    <h3>${escapeHTML(team.name)}</h3>
                                                </div>

                                                <div class="team-card-actions">
                                                    <button
                                                        type="button"
                                                        class="secondary-button"
                                                        data-action="edit-team"
                                                        data-id="${team.id}"
                                                        ${showForm ? 'disabled' : ''}>
                                                        편성 수정
                                                    </button>

                                                    <button
                                                        type="button"
                                                        class="danger-button"
                                                        data-action="delete-team"
                                                        data-id="${team.id}"
                                                        ${showForm ? 'disabled' : ''}>
                                                        전대 해체
                                                    </button>
                                                </div>
                                            </div>

                                            <div class="team-members">
                                                ${
                                                    members.length
                                                    ? members.map(member => `
                                                        <span class="team-member">
                                                            ◈ ${member.id === team.leaderId ? '전대장 · ' : member.id === team.deputyId ? '부전대장 · ' : ''}${escapeHTML(getCharacterDisplayName(member))}
                                                            <small>${escapeHTML(getCharacterTraitText(member) || '특성 없음')}</small>
                                                        </span>
                                                    `).join('')
                                                    : '<span class="muted-text">배치된 인물이 없습니다.</span>'
                                                }
                                            </div>

                                            <div class="team-member-count">
                                                구성원 ${members.length}명
                                            </div>
                                            <div class="team-combat-power">
                                                전투력 ${power.total} <span>(기본 ${power.basePower}${power.technologyBonus ? ` · 기술 강화 +${power.technologyBonus}` : ''}${power.bondBonus ? ` · 유대 +${power.bondBonus}` : ''}${power.synergyBonus ? ` · 스쿼드 시너지 +${power.synergyBonus}` : ''}${power.traitPowerBonus ? ` · 전투 특성 +${power.traitPowerBonus}` : ''})</span>
                                                <small>${escapeHTML(activeTraitText)}</small>
                                                ${power.synergySquads.length ? `<small>시너지: ${power.synergySquads.map(escapeHTML).join(', ')}</small>` : ''}
                                            </div>
                                        </div>
                                    `;
                                }).join('')}
                            </div>
                        `
                    }
                </div>

                <div class="team-list-section">
                    <div class="form-section-title">
                        미편성 인물
                    </div>

                    <div class="team-members">
                        ${
                            game.characters.filter(
                                character => character.teamId === null && !getCharacterCatalogEntry(character)?.nonCombat
                            ).length
                            ? game.characters
                                .filter(character => character.teamId === null && !getCharacterCatalogEntry(character)?.nonCombat)
                                .map(character => `
                                    <span class="team-member">
                                        ◈ ${escapeHTML(getCharacterDisplayName(character))}
                                    </span>
                                `).join('')
                            : '<span class="muted-text">미편성 인물이 없습니다.</span>'
                        }
                    </div>
                </div>
            </div>
        </section>
    `;
}

// 전대 생성 및 편성 저장
document.addEventListener('submit', event => {
    const form = event.target.closest('#team-edit-form');

    if (!form) return;

    event.preventDefault();

    const nameInput = form.querySelector('#team-name');
    const teamName = nameInput.value.trim();

    if (!teamName) {
        nameInput.focus();
        return;
    }

    const selectedCharacterIds = new Set(
        Array.from(form.querySelectorAll('input[name="team-member"]:checked'))
            .map(input => Number(input.value))
    );
    const leaderValue = form.querySelector('[name="team-leader"]')?.value || '';
    const deputyValue = form.querySelector('[name="team-deputy"]')?.value || '';
    const requestedLeaderId = leaderValue ? Number(leaderValue) : null;
    const requestedDeputyId = deputyValue ? Number(deputyValue) : null;
    // 편성에서 제외된 인물의 직책은 저장 시 자동 해제합니다.
    const leaderId = requestedLeaderId !== null && selectedCharacterIds.has(requestedLeaderId) ? requestedLeaderId : null;
    const deputyId = requestedDeputyId !== null && selectedCharacterIds.has(requestedDeputyId) ? requestedDeputyId : null;
    if (leaderId !== null && leaderId === deputyId) {
        showActionToast('직책 지정 확인', [
            { label: '한 인물은 전대장과 부전대장을 동시에 맡을 수 없습니다.', amount: 0, unit: '' }
        ]);
        return;
    }

    const teamCapacity = leaderId === 136 ? 7 : 5;
    if (selectedCharacterIds.size > teamCapacity) {
        showActionToast('편성 인원 초과', [
            { label: `한 전대에는 최대 ${teamCapacity}명까지 편성할 수 있습니다.`, amount: 0, unit: '' }
        ]);
        return;
    }

    let team = editingTeamId !== null
        ? game.teams.find(item => item.id === editingTeamId)
        : null;

    if (team) {
        team.name = teamName;
    } else {
        const nextId = Math.max(0, ...game.teams.map(item => item.id)) + 1;
        team = { id: nextId, name: teamName, leaderId: null, deputyId: null };
        game.teams.push(team);
    }

    game.characters.forEach(character => {
        if (selectedCharacterIds.has(character.id)) {
            character.teamId = team.id;
        } else if (character.teamId === team.id) {
            character.teamId = null;
        }
    });

    team.leaderId = leaderId;
    team.deputyId = deputyId;
    normalizeTeamLeadership(team);

    editingTeamId = null;
    showCreateTeamForm = false;
    renderOrganization();
});

document.addEventListener('change', event => {
    const checkbox = event.target.closest('#team-edit-form input[name="team-member"]');
    if (!checkbox?.checked) return;

    const selected = [...document.querySelectorAll('#team-edit-form input[name="team-member"]:checked')];
    const leaderId = Number(document.querySelector('#team-edit-form [name="team-leader"]')?.value);
    if (selected.length <= (leaderId === 136 ? 7 : 5)) return;

    checkbox.checked = false;
    showActionToast('편성 인원 제한', [
        { label: `한 전대에는 최대 ${leaderId === 136 ? 7 : 5}명까지 편성할 수 있습니다.`, amount: 0, unit: '' }
    ]);
});


// ========================================
// 페이지 내부 클릭 이벤트
// ========================================

document.addEventListener('click', event => {
    const button = event.target.closest('[data-action]');

    if (!button) return;

    const action = button.dataset.action;

    if (action === 'replay-tutorial') {
        openTutorial();
        return;
    }
    if (action === 'audio-settings') {
        openAudioSettings();
        return;
    }

    if (action === 'prepare-active-operation') {
        const operation = game.operationRecords.find(record =>
            record.id === button.dataset.operationId && record.activeOperation
        );
        if (!operation) return;
        game.selectedActiveOperationId = operation.id;
        operation.unread = false;
        updateOperationsNotification();
        navigateTo('sortie');
        return;
    }

    if (action === 'execute-active-operation') {
        executeSortie('active-operation', null, button.dataset.operationId);
        return;
    }

    if (action === 'close-world-map') {
        closeWorldMap();
        return;
    }

    if (action === 'select-world-region') {
        const modal = document.getElementById('world-map-modal');
        const worldAction = modal?.dataset.worldAction;
        const regionId = button.dataset.region;
        closeWorldMap();

        if (worldAction === 'information') {
            startInformationCollection(regionId);
        } else if (worldAction === 'recruitment') {
            startRegionalRecruitment(regionId);
        }
        return;
    }

    const id = Number(button.dataset.id);

    if (action === 'view-character') {
        selectedCharacterId = id;
        renderCharacters();
    }

    if (action === 'back-characters') {
        selectedCharacterId = null;
        renderCharacters();
    }

    if (action === 'awaken-character') {
        awakenCharacter(id);
    }

    // 신규 전대 생성 화면 열기
    if (action === 'open-team-create') {
        editingTeamId = null;
        showCreateTeamForm = true;
        renderOrganization();
    }

    // 기존 전대 편집 화면 열기
    if (action === 'edit-team') {
        showCreateTeamForm = false;
        editingTeamId = id;
        renderOrganization();
    }

    // 전대 생성 및 편집 취소
    if (action === 'cancel-team-edit') {
        editingTeamId = null;
        showCreateTeamForm = false;
        renderOrganization();
    }

    // 전대 해체
    if (action === 'delete-team') {
        const confirmed = confirm('이 전대를 해체하시겠습니까?');

        if (!confirmed) return;

        game.teams = game.teams.filter(
            team => team.id !== id
        );

        // 전대 소속 인물은 미편성 상태로 변경
        game.characters.forEach(character => {
            if (character.teamId === id) {
                character.teamId = null;
            }
        });

        if (editingTeamId === id) {
            editingTeamId = null;
            showCreateTeamForm = false;
        }

        renderOrganization();
    }

    if (action === 'start-tech-research') {
        startTechnologyResearch();
    }

    if (action === 'execute-sortie') {
        executeSortie(button.dataset.sortieType, button.dataset.siteId);
    }
});

document.addEventListener('change', event => {
    const difficultySelect = event.target.closest('[data-sortie-difficulty]');
    if (difficultySelect) {
        const card = difficultySelect.closest('.sortie-card');
        const selectedDifficulty = difficultySelect.dataset.sortieDifficulty === 'dive'
            || difficultySelect.dataset.sortieDifficulty.startsWith('discovered-dive-')
            ? operationDifficultyLevels.find(level => level.level === Number(difficultySelect.value))
            : operationDifficultyLevels.find(level => level.rank === difficultySelect.value);
        const multiplier = selectedDifficulty?.multiplier || 1;
        const previews = [...(card?.querySelectorAll('[data-sortie-preview]') || [])];
        const baseCosts = Object.fromEntries(previews
            .filter(value => Number(value.dataset.baseAmount) < 0)
            .map(value => [value.dataset.sortiePreview, -Number(value.dataset.baseAmount)]));
        const costs = getSortieDifficultyCosts(baseCosts, selectedDifficulty);
        previews.forEach(value => {
            const base = Number(value.dataset.baseAmount);
            const amount = base < 0 ? -costs[value.dataset.sortiePreview] : Math.round(base * multiplier);
            value.textContent = `${amount > 0 ? '+' : ''}${amount}`;
        });
        return;
    }

    const checkbox = event.target.closest('[data-sortie-team]');
    if (!checkbox) return;

    const selected = [...document.querySelectorAll('[data-sortie-team]:checked')];
    if (selected.length > SORTIE_TEAM_LIMITS.standard) {
        checkbox.checked = false;
        showActionToast('전대 선택 제한', [
            { label: '일반 출격에는 전대 하나만 선택할 수 있습니다.', amount: 0, unit: '' }
        ]);
    }

    const chosenIds = new Set([...document.querySelectorAll('[data-sortie-team]:checked')].map(input => Number(input.value)));
    const combinedPower = game.teams
        .filter(team => chosenIds.has(team.id))
        .reduce((total, team) => total + getOperationalTeamPower(team).total, 0);
    const summary = document.getElementById('sortie-selected-team-summary');
    if (summary) summary.textContent = `선택 ${chosenIds.size} / ${SORTIE_TEAM_LIMITS.standard} · 전투력 ${combinedPower}`;
});


// ========================================
// 행동 확인창 및 결과 알림
// ========================================

function showTurnConfirm(title, changes, onConfirm, description = '', options = {}) {
    if (blockForUnresolvedFixedEvent()) return;

    const modal = document.getElementById('action-confirm-modal');
    const titleElement = document.getElementById('action-confirm-title');
    const changesElement = document.getElementById('action-confirm-changes');
    const changesTitleElement = document.getElementById('action-confirm-changes-title');
    const descriptionElement = document.getElementById('action-confirm-description');

    if (!modal || !titleElement || !changesElement) {
        // 모달 요소가 없는 예외 상황에서도 행동을 무단 실행하지 않도록 중단
        console.error('행동 확인창을 찾을 수 없습니다. index.html의 모달 영역을 확인하세요.');
        return;
    }

    titleElement.textContent = title;
    if (changesTitleElement) {
        changesTitleElement.textContent = options.changesTitle || '예상 변동 사항';
    }

    if (descriptionElement) {
        descriptionElement.textContent = description;
        descriptionElement.hidden = !description;
    }

    changesElement.innerHTML = changes.map(change => {
        const positive = change.amount > 0;
        const amountText = `${change.showSign === false ? '' : positive ? '+' : ''}${change.amount}${change.unit || ''}`;
        const emphasis = change.emphasis === 'warning' ? 'warning' : '';
        const tone = emphasis || (change.showSign === false ? '' : positive ? 'positive' : change.amount < 0 ? 'negative' : '');

        return `
            <div class="action-change-row ${tone}">
                <span>${escapeHTML(change.label)}</span>
                <strong>${amountText}</strong>
            </div>
        `;
    }).join('');

    modal.classList.add('visible');
    modal.setAttribute('aria-hidden', 'false');

    const confirmButton = document.getElementById('action-confirm-accept');
    const cancelButton = document.getElementById('action-confirm-cancel');

    const closeModal = () => {
        modal.classList.remove('visible');
        modal.setAttribute('aria-hidden', 'true');
        confirmButton.onclick = null;
        cancelButton.onclick = null;
    };

    cancelButton.onclick = closeModal;

    confirmButton.onclick = () => {
        closeModal();
        onConfirm();
    };
}


function showActionToast(title, changes) {
    const toast = document.getElementById('action-result-toast');
    if (!toast) return;

    const previousPositions = new Map(
        [...toast.children].map(item => [item, item.getBoundingClientRect().top])
    );
    const item = document.createElement('section');
    item.className = 'action-result-toast-item';
    let currentSection = null;
    const changeRows = changes.map(change => {
        const sectionMarkup = change.section && change.section !== currentSection
            ? `<strong class="result-change-section">${escapeHTML(change.section)}</strong>`
            : '';
        if (change.section) currentSection = change.section;
        const positive = change.amount > 0;
        const amountText = `${positive ? '+' : ''}${change.amount}${change.unit || ''}`;
        const amountMarkup = change.amount === 0 && !change.unit
            ? ''
            : `<strong>${amountText}</strong>`;

        return `
            ${sectionMarkup}<span class="result-change ${positive ? 'positive' : change.amount < 0 ? 'negative' : ''}">
                ${escapeHTML(change.label)}
                ${amountMarkup}
            </span>
        `;
    }).join('');

    item.innerHTML = `
        <div class="action-result-indicator"></div>
        <div class="action-result-body">
            <strong>${escapeHTML(title)}</strong>
            <div class="action-result-changes">${changeRows}</div>
        </div>
    `;
    toast.append(item);
    animateActionToastStack(toast, previousPositions);
    item.classList.add('entering');
    item.addEventListener('animationend', () => item.classList.remove('entering'), { once: true });

    setTimeout(() => {
        item.classList.add('dismissing');
        setTimeout(() => {
            const positions = new Map(
                [...toast.children]
                    .filter(child => child !== item)
                    .map(child => [child, child.getBoundingClientRect().top])
            );
            item.remove();
            animateActionToastStack(toast, positions);
        }, 350);
    }, 3400);
}

function animateActionToastStack(container, previousPositions) {
    requestAnimationFrame(() => {
        previousPositions.forEach((previousTop, item) => {
            if (!item.isConnected) return;
            const nextTop = item.getBoundingClientRect().top;
            const offset = previousTop - nextTop;
            if (Math.abs(offset) < 1) return;

            item.animate(
                [{ transform: `translateY(${offset}px)` }, { transform: 'translateY(0)' }],
                { duration: 280, easing: 'ease-out' }
            );
        });
    });
}

function getWorldMapLocation(regionId) {
    return worldMapLocations.find(location => location.id === regionId)
        || worldMapLocations[worldMapLocations.length - 1];
}

function openWorldMap(action) {
    const modal = document.getElementById('world-map-modal');
    const title = document.getElementById('world-map-title');
    const description = document.getElementById('world-map-description');
    const locationGrid = document.getElementById('world-map-locations');
    if (!modal || !title || !description || !locationGrid) return;

    modal.dataset.worldAction = action;
    title.textContent = action === 'information' ? '정보 수집 지역 선택' : '인재 영입 지역 선택';
    description.textContent = action === 'information'
        ? '탐색 지역을 선택하세요. 지역 인물 정보와 영입 지원 자료를 조사합니다.'
        : '영입 지역을 선택하세요. 먼저 등급을 판정한 뒤 지역 소속 인물 여부를 적용합니다.';
    locationGrid.innerHTML = worldMapLocations.map(location => `
        <button type="button"
            class="world-map-location ${location.id === 'random' ? 'random-location' : ''}"
            data-action="select-world-region"
            data-region="${location.id}"
            style="--map-x:${location.x}%;--map-y:${location.y}%">
            <strong>${escapeHTML(location.name)}</strong>
            <span>${location.id === 'random' ? '지역 제한 없음' : '지역 선택'}</span>
        </button>
    `).join('');
    modal.classList.add('visible');
    modal.setAttribute('aria-hidden', 'false');
}

function closeWorldMap() {
    const modal = document.getElementById('world-map-modal');
    if (!modal) return;
    modal.classList.remove('visible');
    modal.setAttribute('aria-hidden', 'true');
}

function startInformationCollection(regionId) {
    const location = getWorldMapLocation(regionId);
    const fundsCost = 70;
    const informationGain = Math.min(
        50,
        game.maxResources.information - game.resources.information
    );

    if (game.resources.funds < fundsCost) {
        showActionToast('정보 수집 불가', [
            { label: `자금 부족 · 필요 ${fundsCost} / 보유 ${game.resources.funds}`, amount: 0, unit: '' }
        ]);
        return;
    }
    if (informationGain <= 0) {
        showActionToast('정보 수집 불가', [
            { label: '정보가 최대치입니다.', amount: 0, unit: '' }
        ]);
        return;
    }

    const changes = [
        { label: '자금', amount: -fundsCost },
        { label: '정보', amount: informationGain },
        { label: '턴 진행', amount: 1, unit: '턴' }
    ];

    showTurnConfirm(`정보 수집 · ${location.name}`, changes, () => {
        changeResource('funds', -fundsCost);
        changeResource('information', informationGain);

        const eligibleBeforeSearch = characterCatalog.filter(character =>
            (regionId === 'random'
                ? isRandomExplorationCharacterCandidate(character)
                : isNormalRecruitCandidate(character))
            && !hasOwnedCharacterIdentity(character.id)
        );
        const localCandidates = regionId === 'random'
            ? eligibleBeforeSearch
            : eligibleBeforeSearch.filter(character => character.region === regionId);
        const specialCandidates = getAvailableSpecialAcquisitionCharacters(regionId);
        const specialDiscoveryChance = specialCandidates.reduce(
            (total, character) => total + character.specialAcquisition.chance,
            0
        );
        const discoveryRoll = Math.random();
        let foundCharacter = rollSpecialAcquisitionCharacter(regionId, discoveryRoll);
        if (!foundCharacter && discoveryRoll < specialDiscoveryChance + 0.05) {
            foundCharacter = pickRandomItem(localCandidates);
        }

        if (foundCharacter) {
            const discoveredCharacter = {
                id: foundCharacter.id,
                name: foundCharacter.name,
                rarity: foundCharacter.rarity,
                region: foundCharacter.region,
                nonCombat: Boolean(foundCharacter.nonCombat),
                teamId: null,
                acquiredTurn: game.turn + 1
            };
            game.characters.push(discoveredCharacter);
            recordCharacterDiscovery(discoveredCharacter);
            const acquisitionChanges = applyCharacterAcquisitionEffects(discoveredCharacter);
            changes.push({ label: `${foundCharacter.name} 영입`, amount: 1, unit: '명' });
            changes.push(...acquisitionChanges);
        }

        // 25% 판정은 인물 발견 판정과 별도로 굴립니다.
        const foundBoostItem = Math.random() < 0.25;
        if (foundBoostItem) {
            const availableTargets = characterCatalog.filter(character =>
                (regionId === 'random'
                    ? isRandomRecruitmentCandidate(character)
                        || (character.enabled === true && character.specialAcquisitionOnly)
                    : isRecruitmentCandidate(character))
                && !hasOwnedCharacterIdentity(character.id)
                && (regionId === 'random' || character.region === regionId)
            );
            const target = pickRandomItem(availableTargets);
            const genericTargets = ['N', 'R'].flatMap(rarity =>
                (genericRecruitPool[rarity] || []).map(name => ({ name, rarity }))
            );
            const genericTarget = target ? null : pickRandomItem(genericTargets);
            game.recruitmentBoostItems.push({
                region: regionId,
                targetId: target ? target.id : null,
                targetName: target ? target.name : genericTarget.name,
                targetRarity: target ? target.rarity : genericTarget.rarity,
                targetGeneric: !target
            });
            changes.push({ label: '지역 인재 영입 정보', amount: 1, unit: '개' });
        }

        const reportParts = [
            `자금 ${fundsCost}를 사용하고 정보 ${informationGain}을 확보했습니다.`,
            foundCharacter ? `${foundCharacter.name}의 합류를 확인했습니다.` : '추가 인물은 발견하지 못했습니다.',
            foundBoostItem ? '지역 인재 영입 정보 아이템을 확보했습니다.' : '추가 영입 정보는 발견하지 못했습니다.'
        ];
        game.intelligence.push({
            title: `${location.name} 탐색 보고서`,
            category: '월드맵 조사',
            description: reportParts.join(' '),
            date: `TURN ${game.turn}`
        });

        const completedTechnologyLevel = advanceGameTurn();
        showTurnActionResult(`${location.name} 정보 수집 완료`, changes, completedTechnologyLevel);
    }, '자금 70을 소비하고 정보 50을 확보합니다. 낮은 확률로 인물을 발견할 수 있으며, 일정 확률로 특정 인물의 영입 확률이 올라가는 아이템을 발견할 수 있습니다.');
}

function startRegionalRecruitment(regionId) {
    const location = getWorldMapLocation(regionId);
    const fundsCost = 150;

    if (game.resources.funds < fundsCost) {
        showActionToast('인재 영입 불가', [
            { label: `자금 부족 · 필요 ${fundsCost} / 보유 ${game.resources.funds}`, amount: 0, unit: '' }
        ]);
        return;
    }

    const changes = [
        { label: '자금', amount: -fundsCost },
        { label: '관할 인물', amount: 1, unit: '명' },
        { label: '턴 진행', amount: 1, unit: '턴' }
    ];

    showTurnConfirm(`인재 영입 · ${location.name}`, changes, () => {
        const currentRates = getSidequestAdjustedRecruitmentRates(getRecruitmentRates(game.resources.reputation), regionId);
        const fixedChanceIds = new Set(getSidequestFixedRecruitCandidates(regionId).map(entry => entry.character.id));
        const specialRecruited = rollSidequestRecruitment(regionId) || rollSpecialAcquisitionCharacter(regionId, Math.random(), fixedChanceIds);
        if (specialRecruited) {
            const satisfiedBoostIndex = game.recruitmentBoostItems.findIndex(item =>
                item.region === regionId && item.targetId === specialRecruited.id
            );
            if (satisfiedBoostIndex !== -1) game.recruitmentBoostItems.splice(satisfiedBoostIndex, 1);
        }
        const recruitmentCandidates = getRegionalRecruitmentCandidates(regionId, fixedChanceIds);
        const recruited = specialRecruited || chooseRecruitmentCharacter(
                recruitmentCandidates,
                currentRates,
                regionId,
                game.recruitmentBoostItems
            );

        if (!recruited) {
            showActionToast('인재 영입 불가', [
                { label: '현재 확률에 해당하는 활성 인물이 없습니다.', amount: 0, unit: '' }
            ]);
            return;
        }

        changeResource('funds', -fundsCost);
        const nextCharacterId = Math.max(
            ...game.characters.map(person => person.id),
            ...characterCatalog.map(character => character.id)
        ) + 1;
        const recruitedCharacter = {
            id: recruited.generic ? nextCharacterId : recruited.id,
            name: recruited.name,
            rarity: recruited.rarity,
            region: recruited.region || null,
            generic: Boolean(recruited.generic),
            teamId: null,
            acquiredTurn: game.turn + 1
        };
        game.characters.push(recruitedCharacter);
        recordCharacterDiscovery(recruitedCharacter);
        changes.push(...applyCharacterAcquisitionEffects(recruitedCharacter));
        const completedTechnologyLevel = advanceGameTurn();
        showTurnActionResult(
            `${location.name} · ${recruited.name} (${recruited.rarity}) 영입 완료`,
            changes,
            completedTechnologyLevel
        );
    }, '자금 150을 소비해 인재 영입을 시도합니다. 인물 등급에 따라 영입확률이 달라지며, 특정 아이템이 있다면 특정 인물의 영입 확률이 올라갑니다.');
}

// ========================================
// 행동 처리
// ========================================

function handleAction(action) {
    console.log(`선택한 행동: ${action}`);

    if (action === 'technology') {
        navigateTo('technology');
        return;
    }

    // 회사 운영: 자금 50 획득, 1턴 소모
    if (action === 'company' || action === 'resource') {
        const currentFunds = game.resources.funds;
        const maxFunds = game.maxResources.funds;
        const gainedFunds = Math.min(50, maxFunds - currentFunds);

        if (gainedFunds <= 0) {
            showActionToast('행동 진행 불가', [
                { label: '자금이 최대치입니다.', amount: 0, unit: '' }
            ]);
            return;
        }

        const changes = [
            { label: '자금', amount: gainedFunds },
            { label: '턴 진행', amount: 1, unit: '턴' }
        ];

        showTurnConfirm('회사 운영', changes, () => {
            changeResource('funds', gainedFunds);
            const completedTechnologyLevel = advanceGameTurn();

            showTurnActionResult('회사 운영 완료', changes, completedTechnologyLevel);
        }, '회사를 운영하여 자금을 조달합니다.');

        return;
    }

    // 정보 수집은 먼저 월드맵에서 탐색 지역을 선택합니다.
    if (action === 'information') {
        const fundsCost = 70;
        if (game.resources.funds < fundsCost) {
            showActionToast('행동 진행 불가', [
                {
                    label: `자금 부족 · 필요 ${fundsCost} / 보유 ${game.resources.funds}`,
                    amount: 0,
                    unit: ''
                }
            ]);
            return;
        }
        if (game.resources.information >= game.maxResources.information) {
            showActionToast('행동 진행 불가', [
                { label: '정보가 최대치입니다.', amount: 0, unit: '' }
            ]);
            return;
        }
        openWorldMap(action);
        return;
    }

    // 인재 영입은 먼저 월드맵에서 모집 지역을 선택합니다.
    if (action === 'recruitment') {
        const fundsCost = 150;
        if (game.resources.funds < fundsCost) {
            showActionToast('인재 영입 불가', [
                {
                    label: `자금 부족 · 필요 ${fundsCost} / 보유 ${game.resources.funds}`,
                    amount: 0,
                    unit: ''
                }
            ]);
            return;
        }
        openWorldMap(action);
        return;
    }

    if (action === 'sortie') {
        navigateTo('sortie');
        return;
    }
}


let sortieFollowupSequence = 0;

function getSortieTraitApplicationFactor(traitCounts, trait) {
    const count = traitCounts.get(trait) || 0;
    if (!count) return 0;
    return count > 1 ? SORTIE_TRAIT_RULES.duplicateTraitMultiplier : 1;
}

function getSortieTraitEffectPreview(traitCounts, operationType, combatPowerBonusPercent = 0, rewardMultiplier = 1, isUnknownDive = false) {
    const preview = [];
    if (combatPowerBonusPercent) preview.push(`전투 전투력 +${Number((combatPowerBonusPercent * 100).toFixed(1))}%`);
    const addResource = (trait, label, amount) => {
        const factor = getSortieTraitApplicationFactor(traitCounts, trait);
        if (factor) preview.push(`${characterTraitLabels[trait]} ${label} +${Math.floor((amount * factor * rewardMultiplier) / 5) * 5}`);
    };
    addResource('insight', '정보', 10);
    addResource('negotiation', '자금', 10);
    addResource('handiness', '이터니움', 10);
    addResource('management', '자금', 15);
    addResource('intelligence', '정보', 10);
    const commandFactor = getSortieTraitApplicationFactor(traitCounts, 'command');
    if (commandFactor && operationType === 'dive' && !isUnknownDive) preview.push(`지휘 다음 심도 권장 전투력 -${25 * commandFactor}`);
    const explorationFactor = getSortieTraitApplicationFactor(traitCounts, 'exploration');
    if (explorationFactor) preview.push(`탐색 인재 발견 확률 +${12.5 * explorationFactor * rewardMultiplier}%`);
    return preview.length ? preview.join(' · ') : '활성 특성 효과 없음';
}

function applySortieTraitRewards(team, changes = [], rewardMultiplier = 1) {
    const { traitCounts } = getTeamLeadershipTraits(team);
    rewardMultiplier *= getTeamupTraitMultiplier(team);
    const resourceLabels = { funds: '자금', eternium: '이터니움', information: '정보' };
    const applyResourceBonus = (trait, resource, amount) => {
        const factor = getSortieTraitApplicationFactor(traitCounts, trait);
        if (!factor) return;
        const roundedAmount = Math.floor((amount * factor * rewardMultiplier) / 5) * 5;
        const before = game.resources[resource];
        changeResource(resource, roundedAmount);
        const actual = game.resources[resource] - before;
        if (actual) changes.push({ label: `${characterTraitLabels[trait]} 성과 · ${resourceLabels[resource]}`, amount: actual, section: '특성 추가 성과' });
    };

    applyResourceBonus('insight', 'information', 10);
    applyResourceBonus('negotiation', 'funds', 10);
    applyResourceBonus('handiness', 'eternium', 10);
    applyResourceBonus('management', 'funds', 15);
    applyResourceBonus('intelligence', 'information', 10);

    const explorationFactor = getSortieTraitApplicationFactor(traitCounts, 'exploration');
    const discoveryChance = 12.5 * explorationFactor * rewardMultiplier;
    if (discoveryChance > 0) {
        const discoverySucceeded = Math.random() * 100 < discoveryChance;
        if (!discoverySucceeded) {
            changes.push({ label: `탐색 성과 · 인재 발견 실패 (${discoveryChance}% 판정)`, amount: 0, unit: '', section: '특성 추가 성과' });
        } else {
            const candidates = characterCatalog.filter(character =>
                isRandomExplorationCharacterCandidate(character)
                && !hasOwnedCharacterIdentity(character.id)
            );
            const rates = getRecruitmentRates(game.resources.reputation);
            let recruited = chooseRecruitmentCharacter(candidates, rates, 'random', []);
            if (!recruited) {
                recruited = { name: pickRandomItem(genericRecruitPool.R), rarity: 'R', generic: true, region: null };
            }
            if (recruited) {
                const nextCharacterId = Math.max(
                    0,
                    ...game.characters.map(person => Number(person.id) || 0),
                    ...characterCatalog.map(character => Number(character.id) || 0)
                ) + 1;
                const discoveredCharacter = recruited.generic
                    ? { id: nextCharacterId, name: recruited.name, rarity: recruited.rarity, region: null, generic: true, teamId: null, acquiredTurn: game.turn }
                    : createCharacterInstance(recruited.id, game.turn);
                if (discoveredCharacter) {
                    game.characters.push(discoveredCharacter);
                    recordCharacterDiscovery(discoveredCharacter);
                    changes.push({ label: `탐색 성과 · ${discoveredCharacter.name} 영입`, amount: 1, unit: '명', section: '특성 추가 성과' });
                    changes.push(...applyCharacterAcquisitionEffects(discoveredCharacter));
                }
            }
        }
    }
    return changes;
}

function createSortieFollowupEvent({ operationType, operationName, difficulty, costs, rewards, team, outcome }) {
    const isDive = operationType === 'dive';
    const isUnknownDive = isDive && difficulty.level === 6;
    const nextDifficulty = isDive
        ? operationDifficultyLevels.find(level => level.level === difficulty.level + 1)
        : operationDifficultyLevels.find(level => level.level === difficulty.level + 1);
    const canContinue = outcome !== '실패' && (isUnknownDive || Boolean(nextDifficulty));
    const followDifficulty = nextDifficulty || difficulty;
    const rewardMultiplier = isUnknownDive ? 5 : 1;
    const multiplier = isDive ? (isUnknownDive ? difficulty.multiplier : followDifficulty.multiplier) : followDifficulty.multiplier;
    const followCosts = getSortieDifficultyCosts(costs, followDifficulty);
    const followRewards = Object.fromEntries(Object.entries(rewards).map(([resource, amount]) => [
        resource, Math.round(amount * (isUnknownDive ? rewardMultiplier : multiplier))
    ]));
    const labels = { funds: '자금', eternium: '이터니움', information: '정보', reputation: '평판' };
    const costPreview = Object.entries(followCosts).map(([resource, amount]) => `${labels[resource]} -${amount}`).join(' · ') || '비용 없음';
    const rewardPreview = Object.entries(followRewards).map(([resource, amount]) => `${labels[resource]} +${amount}`).join(' · ') || '기본 보상 없음';
    const traits = getTeamLeadershipTraits(team).traitCounts;
    const teamPower = getOperationalTeamPower(team);
    const commandFactor = getSortieTraitApplicationFactor(traits, 'command');
    const commandReduction = isDive && !isUnknownDive ? 25 * commandFactor : 0;
    const followRequiredPower = isUnknownDive ? null : Math.max(1, getTeamupRequiredPower(followDifficulty.requiredPower, [team]) - commandReduction);
    const teamHasUr = game.characters.some(character => character.teamId === team.id
        && getCharacterRarity(character) === 'UR'
        && getCharacterBaseCombatPower(character) > 0);
    const anomalySuccessChance = teamHasUr ? 60 : 40;
    const squadModifiers = isUnknownDive ? { failureReduction: 0, greatSuccessBonus: 0 } : getSortieSquadModifiers([team]);
    const chances = isUnknownDive ? null : getTeamupSortieChances(teamPower.total, followRequiredPower, squadModifiers);
    const adjustedFailureChance = isUnknownDive ? 100 - anomalySuccessChance : chances.failure;
    const greatSuccessChance = isUnknownDive
        ? anomalySuccessChance * 0.3
        : chances.great;
    const successChance = isUnknownDive ? anomalySuccessChance : chances.success;
    const eventId = `sortie-followup-${game.turn}-${++sortieFollowupSequence}`;
    const continuation = {
        operationType,
        operationName,
        difficulty: followDifficulty,
        costs: followCosts,
        rewards: followRewards,
        teamId: team.id,
        requiredPower: followRequiredPower,
        baseRequiredPower: followDifficulty.requiredPower,
        commandReduction,
        isUnknownDive,
        successChance: anomalySuccessChance,
        traitRewardMultiplier: rewardMultiplier
    };
    const event = {
        id: eventId,
        type: 'sortie',
        operationEvent: true,
        source: '작전 지원',
        title: isUnknownDive
            ? '심도 측정 불가지역 다이브'
            : isDive
                ? `다이브 후속 작전 · 심도 ${followDifficulty.level}`
                : nextDifficulty ? `${operationName} · ${nextDifficulty.rank}급 추가 계약` : `${operationName} · 상위 계약 없음`,
        body: canContinue
            ? isUnknownDive ? [
                '심도 6의 회수 경로 너머에서 관측 한계를 벗어난 진입 신호가 확인됐습니다. 진입 선택은 턴을 소모하지 않습니다.',
                `전투력 측정: ??? · 성공 판정 ${anomalySuccessChance}% (전대 내 UR 유닛 ${teamHasUr ? '보유' : '미보유'}) · 성공 후 대성공 판정 30%.`,
                `진입 비용: ${costPreview} · 성공 보상: ${rewardPreview} · 특성 추가 보상 ${rewardMultiplier}배.`,
                `성공 시 특성 성과: ${getSortieTraitEffectPreview(teamPower.activeTraitCounts, operationType, teamPower.combatPowerBonusPercent, rewardMultiplier, true)}.`
            ] : [
                isDive
                    ? `회수 지점 너머에서 심도 ${followDifficulty.level}로 이어지는 진입로가 확인됐습니다. 추가 심도에 진입해도 턴은 진행되지 않습니다.`
                    : `작전 현장에서 추가 계약이 접수됐습니다. 현재보다 한 단계 높은 ${followDifficulty.rank}급 작전을 수행하며 턴은 진행되지 않습니다.`,
                `전투력 ${teamPower.total} / 권장 ${followRequiredPower} · 실패 ${adjustedFailureChance}% · 성공 ${successChance}% · 대성공 ${greatSuccessChance}%.`,
                `예상 비용: ${costPreview}. 기본 성공 보상: ${rewardPreview}${commandReduction ? `. 지휘 특성으로 요구 전투력 ${commandReduction} 감소` : ''}.`,
                `성공 시 특성 성과: ${getSortieTraitEffectPreview(teamPower.activeTraitCounts, operationType, teamPower.combatPowerBonusPercent)}.`
            ]
            : [outcome === '실패'
                ? '본 작전이 실패해 추가 목표를 수행할 수 없습니다. 현장을 정리하고 귀환합니다.'
                : isDive
                    ? '현재 다이브에서 진입 가능한 최대 심도에 도달했습니다. 작전을 종료합니다.'
                    : 'S급이 최고 등급이므로 더 높은 추가 계약은 없습니다. 작전을 종료합니다.'],
        choices: canContinue ? [
            {
                label: isDive ? '다음 심도 진입' : `${followDifficulty.rank}급 추가 계약을 수락한다`,
                result: isUnknownDive ? '심도 측정 불가지역 다이브' : isDive ? `심도 ${followDifficulty.level} 추가 작전` : `${followDifficulty.rank}급 추가 계약 작전`,
                previewText: isUnknownDive
                    ? `비용 ${costPreview} · 성공 보상 ${rewardPreview} · 특성 추가 보상 ${rewardMultiplier}배 · 성공 ${anomalySuccessChance}%, 성공 후 대성공 30%`
                    : `비용 ${costPreview} · 기본 보상 ${rewardPreview} · ${getSortieTraitEffectPreview(teamPower.activeTraitCounts, operationType, teamPower.combatPowerBonusPercent)}`,
                effects: Object.entries(followCosts).map(([resource, amount]) => ({ resource, amount: -amount })),
                sortieContinuation: continuation
            },
            { label: '현재 작전을 종료하고 귀환한다', result: '잔여 작전을 종료하고 귀환했습니다.', previewText: '추가 비용 및 보상 없음', effects: [] }
        ] : [
            { label: '확인하고 귀환한다', result: '작전을 종료하고 귀환했습니다.', previewText: '추가 비용 및 보상 없음', effects: [] }
        ]
    };
    confirmedEventDefinitions.push(event);
    game.pendingConfirmedEvents.push(event.id);
}

function resolveSortieContinuation(continuation) {
    const team = game.teams.find(candidate => candidate.id === continuation.teamId);
    if (!team) return [{ label: '편성 전대를 찾을 수 없어 추가 작전을 취소했습니다.', amount: 0, unit: '' }];
    const power = getOperationalTeamPower(team);
    const requiredPower = continuation.requiredPower;
    const modifiers = continuation.isUnknownDive
        ? { failureReduction: 0, greatSuccessBonus: 0 }
        : getSortieSquadModifiers([team]);
    const chances = continuation.isUnknownDive ? null : getTeamupSortieChances(power.total, requiredPower, modifiers);
    const adjustedFailureChance = continuation.isUnknownDive
        ? 100 - continuation.successChance
        : chances.failure;
    const greatSuccessChance = continuation.isUnknownDive
        ? continuation.successChance * 0.3
        : chances.great;
    const successChance = continuation.isUnknownDive
        ? continuation.successChance
        : chances.success;
    Object.entries(continuation.costs).forEach(([resource, amount]) => changeResource(resource, -amount));

    const rollOutcome = () => {
        const roll = Math.random() * 100;
        return continuation.isUnknownDive
            ? roll >= successChance ? '실패' : Math.random() < 0.3 ? '대성공' : '성공'
            : roll < adjustedFailureChance ? '실패' : roll < adjustedFailureChance + successChance ? '성공' : '대성공';
    };
    const outcome = continuation.isUnknownDive ? rollOutcome() : resolveCharacterBattleOutcome([team], rollOutcome, { sortie: true });
    const rewardMultiplier = outcome === '대성공' ? 2 : outcome === '성공' ? 1 : 0;
    const changes = Object.entries(continuation.costs).map(([resource, amount]) => ({
        label: { funds: '자금 비용', eternium: '이터니움 비용' }[resource] || resource,
        amount: -amount,
        section: '추가 작전 비용'
    }));
    refundKarinSortieCosts(team, continuation.costs, outcome, changes);
    applyTeamupRewards(team, changes);
    changes.push(...awardTeamBond([team], outcome === '실패' ? 'sortieFailure' : outcome === '대성공' ? 'sortieGreatSuccess' : 'sortieSuccess'));
    changes.push({
        label: `성공 시 특성 성과 · ${getSortieTraitEffectPreview(power.activeTraitCounts, continuation.operationType, power.combatPowerBonusPercent)}`,
        amount: 0,
        unit: '',
        section: '특성 적용'
    });
    if (rewardMultiplier) {
        Object.entries(continuation.rewards).forEach(([resource, amount]) => {
            const before = game.resources[resource];
            changeResource(resource, Math.min(amount * rewardMultiplier, game.maxResources[resource] - before));
            const actual = game.resources[resource] - before;
            if (actual) changes.push({ label: labelsForSortieResource(resource), amount: actual, section: '추가 작전 기본 보상' });
        });
        applySortieTraitRewards(team, changes, continuation.traitRewardMultiplier || 1);
    }
    changes.push({
        label: continuation.isUnknownDive
            ? `심도 측정 불가지역 판정 · ${outcome} · 전투력 ??? · 성공 ${successChance}% · 성공 후 대성공 30%`
            : `추가 작전 판정 · ${outcome} · 전투력 ${power.total} / 권장 ${requiredPower}`,
        amount: 0,
        unit: '',
        section: '작전 판정'
    });
    game.operationRecords.unshift({
        name: `${team.name} · ${continuation.isUnknownDive ? '심도 측정 불가지역 다이브' : `${continuation.operationName}${continuation.operationType === 'dive' ? ` · 심도 ${continuation.difficulty.level}` : ` · ${continuation.difficulty.rank}급 추가 계약`}`}`,
        result: `추가 작전 ${outcome}`,
        description: continuation.isUnknownDive
            ? `전투력 ??? · 성공 판정 ${successChance}% · 성공 후 대성공 30% · 실패 ${adjustedFailureChance}% · 턴 소모 없음`
            : `전투력 ${power.total} / 권장 ${requiredPower} · 성공 ${successChance}% · 대성공 ${greatSuccessChance}% · 실패 ${adjustedFailureChance}% · 턴 소모 없음`,
        episode: game.episode,
        turn: game.turn
    });
    updateOperationsNotification();
    return [{ label: `추가 작전 ${outcome}`, amount: 0, unit: '', section: '작전 판정' }, ...changes];
}

function labelsForSortieResource(resource) {
    return { funds: '자금', eternium: '이터니움', information: '정보', reputation: '평판' }[resource] || resource;
}

function executeSortie(type, siteId = null, activeOperationId = null) {
    const operationTypes = {
        dive: {
            name: '다이브',
            costs: { funds: 30 },
            rewards: { eternium: 50, information: 10 }
        },
        commission: {
            name: '의뢰',
            costs: { eternium: 30 },
            rewards: { funds: 60, reputation: 20 }
        },
        defense: {
            name: '방호 작전',
            costs: { funds: 30, eternium: 30 },
            rewards: { reputation: 70 }
        }
    };
    const activeRecord = type === 'active-operation'
        ? game.operationRecords.find(record => record.id === activeOperationId && record.activeOperation)
        : null;
    if (type === 'active-operation' && !activeRecord) return;

    const operationType = activeRecord?.operationType || type;
    const difficulty = activeRecord
        ? operationDifficultyLevels.find(level => level.level === activeRecord.difficultyLevel)
        : null;
    const difficultySelectKey = type === 'discovered-dive'
        ? `discovered-dive-${siteId}`
        : operationType;
    const difficultyInput = document.querySelector(`[data-sortie-difficulty="${difficultySelectKey}"]`);
    const selectedDifficultyValue = difficultyInput?.value;
    const selectedDifficulty = activeRecord
        ? difficulty
        : operationType === 'dive' || type === 'discovered-dive'
            ? operationDifficultyLevels.find(level => level.level === Number(selectedDifficultyValue))
            : operationDifficultyLevels.find(level => level.rank === selectedDifficultyValue);
    const discoveredSite = type === 'discovered-dive'
        ? game.discoveredDiveSites.find(site => site.id === siteId)
        : null;
    const operation = activeRecord
        ? {
            name: activeRecord.name,
            costs: activeRecord.operationType === 'dive' ? operationTypes.dive.costs : operationTypes.commission.costs,
            rewards: activeRecord.operationType === 'dive' ? operationTypes.dive.rewards : operationTypes.commission.rewards
        }
        : discoveredSite
        ? {
            name: `${discoveredSite.name} 다이브`,
            costs: { funds: 30 },
            rewards: discoveredSite.rewards
        }
        : operationTypes[operationType];

    if (!operation) return;

    const selectedTeamIds = [...document.querySelectorAll('[data-sortie-team]:checked')].map(input => Number(input.value));
    const selectedTeams = game.teams.filter(team => selectedTeamIds.includes(team.id));
    if (selectedTeams.length < 1 || selectedTeams.length > SORTIE_TEAM_LIMITS.standard) {
        showActionToast('출격 불가', [{ label: '일반 출격 전대를 하나 선택하세요.', amount: 0, unit: '' }]);
        return;
    }

    const sortieTeams = selectedTeams.map(team => ({ team, power: getOperationalTeamPower(team) }));
    const totalPower = sortieTeams.reduce((total, entry) => total + entry.power.total, 0);
    const baseRequiredPower = selectedDifficulty?.requiredPower || activeRecord?.requiredPower || 0;
    const requiredPower = baseRequiredPower ? getTeamupRequiredPower(baseRequiredPower, selectedTeams) : 0;
    if (!selectedDifficulty || requiredPower <= 0) {
        showActionToast('작전 난이도 확인 불가', [{ label: '선택한 작전의 권장 전투력을 확인할 수 없습니다.', amount: 0, unit: '' }]);
        return;
    }

    const squadModifiers = getSortieSquadModifiers(selectedTeams);
    const { failure: adjustedFailureChance, great: greatSuccessChance, success: successChance } =
        getTeamupSortieChances(totalPower, requiredPower, squadModifiers);

    const multiplier = selectedDifficulty.multiplier;
    const scaledCosts = getSortieDifficultyCosts(operation.costs, selectedDifficulty);
    const scaledRewards = Object.fromEntries(Object.entries(operation.rewards).map(([resource, amount]) => [resource, Math.round(amount * multiplier)]));

    const insufficientResource = Object.entries(scaledCosts).find(
        ([resource, cost]) => game.resources[resource] < cost
    );

    if (insufficientResource) {
        const [resource, cost] = insufficientResource;
        const resourceNames = {
            funds: '자금',
            eternium: '이터니움'
        };

        showActionToast(`${operation.name} 출격 불가`, [
            {
                label: `${resourceNames[resource]} 부족 · 필요 ${cost} / 보유 ${game.resources[resource]}`,
                amount: 0,
                unit: ''
            }
        ]);
        return;
    }

    const teamNames = selectedTeams.map(team => team.name);
    const leadershipRows = sortieTeams.flatMap(({ team, power }) => {
        const holders = power.leadership.holders;
        const rolesText = holders.length
            ? holders.map(holder => `${holder.title} ${getCharacterDisplayName(holder.character)} [${holder.traits.map(trait => characterTraitLabels[trait] || trait).join(', ') || '특성 없음'}]`).join(' · ')
            : '전대장과 부전대장이 지정되지 않았습니다.';
        return [
            { label: rolesText, amount: 0, unit: '', section: '전대 및 적용 특성' },
            { label: `성공 시 특성 성과 · ${getSortieTraitEffectPreview(power.activeTraitCounts, operationType, power.combatPowerBonusPercent)}`, amount: 0, unit: '', section: '전대 및 적용 특성' },
            ...(power.traitPowerBonus > 0 ? [{ label: '전투 특성 전투력 보정', amount: power.traitPowerBonus, section: '추가 작전 성과' }] : [])
        ];
    });
    const changes = [
        { label: '권장 전투력', amount: requiredPower, showSign: false },
        { label: '현재 전투력', amount: totalPower, showSign: false, emphasis: totalPower < requiredPower ? 'warning' : '' },
        { label: '실패 확률', amount: adjustedFailureChance, unit: '%', showSign: false, emphasis: adjustedFailureChance > 0 ? 'warning' : '' },
        { label: '성공 확률', amount: successChance, unit: '%', showSign: false },
        { label: '대성공 확률', amount: greatSuccessChance, unit: '%', showSign: false },
        ...leadershipRows,
        ...Object.entries(scaledCosts).map(([resource, amount]) => ({
            label: { funds: '자금 비용', eternium: '이터니움 비용' }[resource],
            amount: -amount,
            section: '기본 비용'
        })),
        ...Object.entries(scaledRewards).map(([resource, amount]) => ({
            label: `성공 보상 · ${{ funds: '자금', eternium: '이터니움', information: '정보', reputation: '평판' }[resource]}`,
            amount: Math.min(amount, game.maxResources[resource] - game.resources[resource]),
            section: '기본 보상'
        }))
    ];

    showTurnConfirm(`${operation.name} 출격`, changes, () => {
        Object.entries(scaledCosts).forEach(([resource, amount]) => {
            changeResource(resource, -amount);
        });

        const outcome = resolveCharacterBattleOutcome(selectedTeams, () => {
            const roll = Math.random() * 100;
            return roll < adjustedFailureChance ? '실패' : roll < adjustedFailureChance + successChance ? '성공' : '대성공';
        }, { sortie: true });
        const rewardMultiplier = outcome === '대성공' ? 2 : outcome === '성공' ? 1 : 0;
        const resultChanges = Object.entries(scaledCosts).map(([resource, amount]) => ({
            label: { funds: '자금', eternium: '이터니움' }[resource],
            amount: -amount,
            section: '기본 비용'
        }));
        refundKarinSortieCosts(selectedTeams[0], scaledCosts, outcome, resultChanges);
        applyTeamupRewards(selectedTeams[0], resultChanges);
        resultChanges.push(...awardTeamBond(selectedTeams, outcome === '실패' ? 'sortieFailure' : outcome === '대성공' ? 'sortieGreatSuccess' : 'sortieSuccess'));

        sortieTeams.forEach(({ power }) => {
            if (power.activeTraitCounts.size) {
                const activeTraits = [...power.activeTraitCounts.entries()]
                    .map(([trait, count]) => `${characterTraitLabels[trait] || trait}${count > 1 ? ' ×1.5' : ''}`)
                    .join(' · ');
                resultChanges.push({ label: `적용 특성 · ${activeTraits || '없음'}`, amount: 0, unit: '', section: '추가 작전 성과' });
            }
            if (power.traitPowerBonus > 0) {
                resultChanges.push({ label: '전투 특성 전투력 보정', amount: power.traitPowerBonus, section: '추가 작전 성과' });
            }
        });

        if (rewardMultiplier > 0) {
            Object.entries(scaledRewards).forEach(([resource, amount]) => {
                const actualAmount = Math.min(
                    amount * rewardMultiplier,
                    game.maxResources[resource] - game.resources[resource]
                );
                changeResource(resource, actualAmount);
                resultChanges.push({
                    label: { funds: '자금', eternium: '이터니움', information: '정보', reputation: '평판' }[resource],
                    amount: actualAmount,
                    section: '기본 보상'
                });
            });
            applySortieTraitRewards(selectedTeams[0], resultChanges);
        }
        resultChanges.push({
            label: `판정 · ${teamNames.join(' · ')} 전대 전투력 ${totalPower} / 권장 ${requiredPower}`,
            amount: 0,
            unit: ''
        });
        resultChanges.push({ label: '턴 진행', amount: 1, unit: '턴' });

        if (activeRecord) {
            activeRecord.activeOperation = false;
            activeRecord.unread = false;
            activeRecord.result = `작전 ${outcome}`;
            activeRecord.description = `${teamNames.join(' · ')} 전대가 전투력 ${totalPower}으로 작전을 수행했습니다. 성공 ${successChance}% · 대성공 ${greatSuccessChance}% · 실패 ${adjustedFailureChance}%.`;
        }

        createSortieFollowupEvent({
            operationType,
            operationName: operation.name,
            difficulty: selectedDifficulty,
            costs: operation.costs,
            rewards: operation.rewards,
            team: selectedTeams[0],
            outcome
        });

        // 현재 출격 페이지 기록을 상황판으로 대체해, 뒤로 가기로 같은 출격 화면을 다시 거치지 않게 합니다.
        navigateTo('dashboard', { replaceHistory: true });
        const completedTechnologyLevel = advanceGameTurn();
        if (!activeRecord) {
            game.operationRecords.unshift({
                name: `${teamNames.join(' · ')} · ${operation.name}${selectedDifficulty ? ` · ${operationType === 'dive' || type === 'discovered-dive' ? `심도 ${selectedDifficulty.level}` : `${selectedDifficulty.rank}급`}` : ''}`,
                result: `작전 ${outcome}`,
                description: `${teamNames.join(' · ')} 전대가 전투력 ${totalPower}으로 작전을 수행했습니다. 성공 ${successChance}% · 대성공 ${greatSuccessChance}% · 실패 ${adjustedFailureChance}%.`,
                episode: game.episode,
                turn: game.turn
            });
        }
        game.selectedActiveOperationId = null;
        updateOperationsNotification();

        showTurnActionResult(`${operation.name} · ${outcome}`, resultChanges, completedTechnologyLevel);
    }, '', { changesTitle: '출격 정보' });
}


// ========================================
// 회차 메타 진행 및 메인 화면
// ========================================

const metaResourceLabels = {
    funds: '자금', eternium: '이터니움', reputation: '평판', information: '정보',
    causality: '인과율', collapse: '붕괴율'
};

function saveMetaProgress() {
    try {
        localStorage.setItem(metaStorageKey, JSON.stringify(metaProgress));
    } catch (error) {
        console.warn('회차 데이터 저장에 실패했습니다.', error);
    }
}

function isHeadhuntRarityUnlocked(rarity) {
    // 에피소드 3 클리어가 구현되면 해당 클리어 기록을 확인하도록 변경합니다.
    return headhuntRarities.includes(rarity) && rarity !== 'UR';
}

function isHeadhuntEligible(character) {
    return Boolean(character
        && headhuntRarities.includes(character.rarity)
        && !character.awakeningOnly
        && !character.generic
        && isHeadhuntRarityUnlocked(character.rarity)
        && (metaProgress.discoveredCharacterIds || []).includes(character.id));
}

function renderHeadhuntInventory() {
    return `<div class="headhunt-inventory"><strong>보유중인 헤드헌팅 권</strong><div class="headhunt-tickets">${headhuntRarities.map(rarity =>
        `<span class="archive-tag archive-tag-rarity rarity-${rarity.toLowerCase()} ${isHeadhuntRarityUnlocked(rarity) ? '' : 'headhunt-locked'}">${rarity} ${metaProgress.headhuntTickets[rarity] || 0}개${isHeadhuntRarityUnlocked(rarity) ? '' : ' · 잠김'}</span>`
    ).join('')}</div></div>`;
}

function renderHeadhuntShop() {
    return `<section class="observatory-preserve"><div class="observatory-category">04 / 인물 영입</div>
        <h3>헤드헌팅 권</h3><p class="observatory-card-desc">구매 후 인물 도감에서 사용합니다. 사용 전까지 영구 보관됩니다. 도감에 추가된 인물에게만 사용 가능합니다.</p>
        <div class="observatory-preserve-list">${headhuntRarities.map(rarity => {
            const locked = !isHeadhuntRarityUnlocked(rarity);
            const cost = headhuntTicketCosts[rarity];
            return `<article class="observatory-preserve-item"><strong>${rarity} 헤드헌팅 권</strong>
                <p>보유 ${metaProgress.headhuntTickets[rarity] || 0}개${locked ? ' · 에피소드 3 클리어 후 개방 예정' : ''}</p>
                ${locked
                    ? '<span class="headhunt-shop-locked">구매 잠김</span>'
                    : `<button type="button" class="secondary-button" data-buy-headhunt="${rarity}" ${observatoryBusy || metaProgress.alterium < cost ? 'disabled' : ''}>얼터니움 ${cost} · 구매</button>`}</article>`;
        }).join('')}</div></section>`;
}

function buyHeadhuntTicket(rarity) {
    const cost = headhuntTicketCosts[rarity];
    if (!headhuntRarities.includes(rarity) || !cost || observatoryBusy
        || !isHeadhuntRarityUnlocked(rarity) || metaProgress.alterium < cost) return;
    metaProgress.alterium -= cost;
    metaProgress.headhuntTickets[rarity] += 1;
    saveMetaProgress();
    renderWorldlineObservatory();
    typeObservatoryDialogue(Boolean(metaProgress.lastRunResult));
}

function useHeadhuntTicket(id) {
    const character = characterCatalog.find(entry => entry.id === id);
    if (!isHeadhuntEligible(character) || !metaProgress.headhuntTickets[character.rarity]) return;
    if (metaProgress.pendingHeadhuntIds.includes(id)) return;
    if (runActive && (!isCharacterEpisodeUnlocked(character) || hasOwnedCharacterIdentity(id))) return;
    if (!runActive && (initialCharacterIds.includes(id) || id === managementStartCharacterId
        || (id === 65 && metaProgress.upgrades.sigma))) return;

    metaProgress.headhuntTickets[character.rarity] -= 1;
    if (runActive) {
        const instance = createCharacterInstance(id, game.turn);
        game.characters.push(instance);
        recordCharacterDiscovery(instance);
        const changes = applyCharacterAcquisitionEffects(instance);
        saveMetaProgress();
        renderCharacterArchive();
        updateUI();
        showActionToast(`${character.name} 영입`, [{ label: '헤드헌팅', amount: 1, unit: '명' }, ...changes]);
    } else {
        metaProgress.pendingHeadhuntIds.push(id);
        saveMetaProgress();
        renderMainMenu('characters');
    }
}

function recordCharacterDiscovery(characterOrId) {
    const characterId = Number(typeof characterOrId === 'object' ? characterOrId?.id : characterOrId);
    if (!Number.isFinite(characterId) || !characterCatalog.some(character => character.id === characterId)) return;
    metaProgress.discoveredCharacterIds ||= [];
    if (metaProgress.discoveredCharacterIds.includes(characterId)) return;
    metaProgress.discoveredCharacterIds.push(characterId);
    refreshArchiveUnlocks();
    saveMetaProgress();
}

function getDiscoveredCharacterIds() {
    const discovered = new Set(metaProgress.discoveredCharacterIds || []);
    (runActive ? game.characters : []).forEach(character => {
        if (!character.generic && characterCatalog.some(entry => entry.id === character.id)) discovered.add(character.id);
    });
    return discovered;
}

function renderCharacterArchiveCard(character, discoveredIds) {
    const isDiscovered = discoveredIds.has(character.id);
    if (!isDiscovered) {
        return `<article class="archive-card archive-card-undiscovered" aria-label="미확인 인물"><div class="archive-tags"><span class="archive-tag archive-tag-status is-unknown">미확인</span></div><h3>???</h3><p>인물 정보가 확인되지 않았습니다.</p></article>`;
    }
    const power = getCharacterBaseCombatPower({ id: character.id, rarity: character.rarity, name: character.name });
    const recruitmentStatus = character.specialAcquisitionOnly
        ? { label: '특수 획득', className: 'is-special' }
        : character.enabled || character.recruitmentAvailable
            ? { label: '영입 가능', className: 'is-available' }
            : { label: '영입 제한', className: 'is-disabled' };
    const location = character.region ? getWorldMapLocation(character.region).name : '소속 미지정';
    const teamupNames = getCharacterTeamupNames(character).join(' / ');
    const description = character.passiveDescription || (character.awakeningOnly ? '각성 형태 인물 데이터' : `${teamupNames || '독립'} 소속 인물 데이터`);
    const tags = [
        `<span class="archive-tag archive-tag-rarity rarity-${character.rarity.toLowerCase()}">${escapeHTML(character.rarity)}</span>`,
        '<span class="archive-tag archive-tag-status is-known">기록 확인</span>',
        `<span class="archive-tag archive-tag-recruitment ${recruitmentStatus.className}">${recruitmentStatus.label}</span>`,
        character.personnelType ? `<span class="archive-tag archive-tag-personnel archive-tag-personnel-${escapeHTML(character.personnelType)}">${escapeHTML(personnelTypeLabels[character.personnelType] || character.personnelType)}</span>` : '',
        ...(character.traits || []).map((trait, index) => {
            const required = getTraitUnlockLevel(character.traits, index);
            const locked = getBondLevel(character.id) < required;
            return `<span class="archive-tag archive-tag-type ${locked ? 'is-locked-trait' : ''}">${escapeHTML(characterTraitLabels[trait] || trait)}${locked ? ' · Lv.' + required + ' 잠김' : ''}</span>`;
        }),
        character.awakeningOnly ? '<span class="archive-tag archive-tag-type">각성형</span>' : ''
    ].filter(Boolean).join('');
    const owned = runActive && hasOwnedCharacterIdentity(character.id);
    const ownedAsOtherForm = owned && !game.characters.some(person => person.id === character.id);
    const pending = metaProgress.pendingHeadhuntIds.includes(character.id);
    const startMember = !runActive && (initialCharacterIds.includes(character.id)
        || character.id === managementStartCharacterId || (character.id === 65 && metaProgress.upgrades.sigma));
    const locked = runActive && !isCharacterEpisodeUnlocked(character);
    const tickets = metaProgress.headhuntTickets[character.rarity] || 0;
    const headhunt = character.awakeningOnly ? '<p>각성으로만 획득할 수 있습니다.</p>'
        : !isHeadhuntEligible(character) ? '<p>에피소드 3 클리어 후 UR 헤드헌팅이 개방될 예정입니다.</p>'
        : `<button type="button" class="secondary-button" data-use-headhunt="${character.id}" ${owned || pending || startMember || locked || !tickets ? 'disabled' : ''}>
            ${ownedAsOtherForm ? '각성 형태 합류 중' : owned ? '현재 합류 중' : pending ? '다음 회차 합류 예정' : startMember ? '시작 시 합류' : locked ? '2부 개방 후 영입 가능' : !tickets ? '헤드헌팅 권 부족' : '헤드헌팅 권 사용'}</button>`;
    return `<article class="archive-card"><div class="archive-tags">${tags}</div><h3>${escapeHTML(character.name)}</h3><p>${escapeHTML(teamupNames || '소속 기록 없음')} · ${escapeHTML(location)}</p><p>기본 전투력 ${power}</p><p>${escapeHTML(description)}</p>${renderBondDetails(character)}${headhunt}</article>`;
}

function getObservatoryPersona() {
    return (metaProgress.upgrades.sigma || 0) > 0
        ? {
            name: '시그마', caption: 'WORLDLINE ARCHIVE · SIGMA', insignia: 'Σ', isSigma: true,
            dialogue: '세계선 사이의 기록이 확인됐어, 아빠! 여기서 얼터니움을 써서 다음 세계선은 더 강해질 수 있어. 준비가 끝나면 바로 출발하자!'
        }
        : {
            name: '하이브컨트롤', caption: 'WORLDLINE ARCHIVE · HIVE CONTROL', insignia: 'HC', isSigma: false,
            dialogue: '세계선 기록 확인 완료. 얼터니움과 계승 가능 기록을 표시합니다. 준비가 완료되면 다음 세계선 관측을 개시하십시오.'
        };
}

function typeObservatoryDialogue(fromRun = false) {
    if (observatoryTypeTimer) clearInterval(observatoryTypeTimer);
    const dialogue = document.getElementById('observatory-dialogue');
    if (!dialogue) return;
    const persona = getObservatoryPersona();
    const text = fromRun && persona.isSigma
        ? `이전 세계선 기록도 잘 정리됐어, 아빠! 인과율 ${metaProgress.lastRunCausality}%에 따라 얼터니움 ${metaProgress.lastRunAlterium}개를 얻었어. 기록을 보정하고 다음 세계선으로 가자!`
        : fromRun
            ? `이전 세계선 정산 완료. 인과율 ${metaProgress.lastRunCausality}%에 따라 얼터니움 ${metaProgress.lastRunAlterium}개를 지급했습니다. 계승 기록을 확인하고 다음 관측을 준비하십시오.`
            : persona.dialogue;
    dialogue.textContent = '';
    let index = 0;
    observatoryTypeTimer = setInterval(() => {
        const currentDialogue = document.getElementById('observatory-dialogue');
        if (!currentDialogue) { clearInterval(observatoryTypeTimer); return; }
        currentDialogue.textContent = text.slice(0, ++index);
        if (index >= text.length) clearInterval(observatoryTypeTimer);
    }, 24);
}

function renderObservatoryUpgradeCard({ key, name, description, level, maxLevel, currentEffect, nextEffect, cost, owned = false }) {
    const isMax = level >= maxLevel;
    const segments = Array.from({ length: maxLevel }, (_, index) => `<span class="${index < level ? 'filled' : ''}"></span>`).join('');
    const canBuy = !observatoryBusy && !isMax && !owned && metaProgress.alterium >= cost;
    const buttonLabel = isMax ? 'MAX' : owned ? '해금 완료' : `강화 · 얼터니움 ${cost}`;
    return `<article class="observatory-card" data-observatory-card="${key}">
        <div class="observatory-card-top"><h3>${escapeHTML(name)}</h3><span class="observatory-level">${isMax ? 'MAX' : `${level} / ${maxLevel}`}</span></div>
        <p class="observatory-card-desc">${escapeHTML(description)}</p>
        <div class="observatory-level-track" aria-label="강화 ${level}/${maxLevel}">${segments}</div>
        <div class="observatory-effect-row"><span>현재 효과</span><strong>${escapeHTML(currentEffect)}</strong></div>
        <div class="observatory-effect-row"><span>다음 단계</span><strong>${escapeHTML(isMax || owned ? '—' : nextEffect)}</strong></div>
        <button type="button" class="secondary-button" data-meta-upgrade="${key}" ${canBuy ? '' : 'disabled'}>${buttonLabel}</button>
    </article>`;
}

function renderWorldlineObservatory() {
    const content = document.getElementById('observatory-content');
    if (!content) return;
    const growthMarkup = observatoryGrowthItems.map(item => {
        const level = metaProgress.upgrades[item.key] || 0;
        return renderObservatoryUpgradeCard({ ...item, level, maxLevel: 5, cost: 5 + level,
            currentEffect: level ? `시작 ${item.resource} +${level * 100}` : '추가 효과 없음',
            nextEffect: `시작 ${item.resource} +${(level + 1) * 100}` });
    }).join('');
    const hopeLevel = metaProgress.upgrades.hope || 0;
    const sigmaLevel = metaProgress.upgrades.sigma || 0;
    const persona = getObservatoryPersona();
    const hopeMarkup = renderObservatoryUpgradeCard({ key: 'hope', name: '희망의 파편', description: '새 세계선을 시작할 때 인과율을 확보합니다.', level: hopeLevel, maxLevel: 3, cost: 8 + hopeLevel,
        currentEffect: hopeLevel ? `시작 인과율 +${hopeLevel * 5}%` : '추가 효과 없음', nextEffect: `시작 인과율 +${(hopeLevel + 1) * 5}%` });
    const sigmaMarkup = renderObservatoryUpgradeCard({ key: 'sigma', name: '코드: Σ', description: '해금 시 이후 모든 새 회차에 시그마가 합류합니다.', level: sigmaLevel, maxLevel: 1, cost: 25,
        currentEffect: sigmaLevel ? '시그마 시작 합류' : '미해금', nextEffect: '시그마 시작 합류', owned: sigmaLevel > 0 });
    const purificationLevel = Math.min(purificationUpgradeCosts.length, metaProgress.upgrades.purification || 0);
    const purificationMarkup = renderObservatoryUpgradeCard({
        key: 'purification', name: '정화력 강화', description: '회차 정산 시 획득하는 얼터니움의 배율을 높입니다.',
        level: purificationLevel, maxLevel: purificationUpgradeCosts.length,
        cost: purificationUpgradeCosts[purificationLevel],
        currentEffect: `얼터니움 획득 ×${(1 + purificationLevel / 5).toFixed(1)}`,
        nextEffect: `얼터니움 획득 ×${(1 + (purificationLevel + 1) / 5).toFixed(1)}`
    });
    const result = metaProgress.lastRunResult
        ? `<div class="observatory-last-run"><span><strong>이전 회차 정산</strong> · ${metaProgress.lastRunResult === 'victory' ? '전면전 승리' : '작전 종료'} / 인과율 ${metaProgress.lastRunCausality ?? 0}%</span><span>획득 얼터니움 <strong>+${metaProgress.lastRunAlterium || 0}</strong></span></div>`
        : '<div class="observatory-last-run"><span><strong>관측 기록</strong> · 첫 세계선 진입 준비 완료</span><span>이전 회차 정산 기록 없음</span></div>';

    content.innerHTML = `
        <header class="observatory-header"><div><div class="observatory-kicker">INTERWORLD OBSERVATION BUREAU</div><h1>세계선 관측실</h1><p class="observatory-subtitle">붕괴와 다음 가능성 사이, 기록을 계승하고 관측을 재개합니다.</p></div>
            <div class="observatory-header-meta"><div class="observatory-run"><span class="observatory-label">WORLDLINE</span><strong>${String(metaProgress.endedRuns + 1).padStart(2, '0')}</strong></div><div class="observatory-wallet"><span class="observatory-label">ALTERIUM</span><strong data-observatory-wallet>${metaProgress.alterium}</strong></div><button type="button" class="secondary-button" data-observatory-action="close" ${observatoryBusy ? 'disabled' : ''}>관측실 나가기</button></div></header>
        ${result}
        <div class="observatory-layout"><aside class="observatory-advisor ${persona.isSigma ? 'is-sigma' : 'is-hive-control'}"><div class="observatory-label">OBSERVATION ASSISTANT</div><div class="advisor-placeholder" aria-label="추후 조력자 일러스트로 교체할 수 있는 관측실 아바타 영역"><div class="advisor-insignia">${persona.insignia}</div></div><div class="advisor-caption">${persona.caption}</div><h2 class="advisor-name">${persona.name}</h2><p id="observatory-dialogue" class="advisor-dialogue" aria-live="polite">${escapeHTML(persona.dialogue)}</p></aside>
            <section class="observatory-upgrades" aria-label="회차 강화 항목"><div class="observatory-section-heading"><div><div class="observatory-kicker">PERSISTENT RECORDS</div><h2>계승 기록 보정</h2></div><span class="meta-muted">강화 효과는 회차를 넘어 유지됩니다.</span></div>
                <div class="observatory-category">01 / 성장 부스트</div><div class="observatory-upgrade-grid">${growthMarkup}</div><div class="observatory-category">02 / 인과율 보정 및 특수 기록</div><div class="observatory-upgrade-grid">${hopeMarkup}${sigmaMarkup}</div>
                <div class="observatory-category">03 / 정산 보정</div><div class="observatory-upgrade-grid">${purificationMarkup}</div>
                ${renderHeadhuntShop()}
            </section></div>
        <footer class="observatory-footer"><span class="observatory-footer-note">강화 내용과 보유 얼터니움은 현재 회차 진행 데이터와 분리해 기록됩니다.</span><button type="button" class="primary-button observatory-start" data-observatory-action="start" ${observatoryBusy ? 'disabled' : ''}>다음 세계선 관측 개시　→</button></footer>`;
}

function openWorldlineObservatory({ fromRun = false } = {}) {
    const screen = document.getElementById('worldline-observatory');
    if (!screen || observatoryBusy) return;
    if (fromRun) {
        document.getElementById('main-menu').hidden = true;
        document.getElementById('game-shell').hidden = true;
    }
    renderWorldlineObservatory();
    screen.hidden = false;
    screen.setAttribute('aria-hidden', 'false');
    screen.classList.remove('is-leaving', 'is-entering');
    void screen.offsetWidth;
    screen.classList.add('is-entering');
    typeObservatoryDialogue(fromRun && Boolean(metaProgress.lastRunResult));
}

function closeWorldlineObservatory() {
    const screen = document.getElementById('worldline-observatory');
    if (!screen || observatoryBusy) return;
    if (observatoryTypeTimer) clearInterval(observatoryTypeTimer);
    screen.classList.remove('is-entering');
    screen.classList.add('is-leaving');
    observatoryBusy = true;
    window.setTimeout(() => {
        screen.hidden = true;
        screen.setAttribute('aria-hidden', 'true');
        screen.classList.remove('is-leaving');
        observatoryBusy = false;
        document.getElementById('main-menu').hidden = false;
        renderMainMenu('home');
    }, 480);
}

function startNextWorldline() {
    if (observatoryBusy) return;
    const screen = document.getElementById('worldline-observatory');
    observatoryBusy = true;
    if (observatoryTypeTimer) clearInterval(observatoryTypeTimer);
    screen?.classList.remove('is-entering');
    screen?.classList.add('is-leaving');
    window.setTimeout(() => {
        if (screen) { screen.hidden = true; screen.setAttribute('aria-hidden', 'true'); screen.classList.remove('is-leaving'); }
        observatoryBusy = false;
        beginNewRun();
    }, 480);
}

function renderMainMenu(section = activeMenuSection) {
    if (section === 'upgrades') {
        activeMenuSection = 'upgrades';
        openWorldlineObservatory();
        return;
    }
    activeMenuSection = section;
    const menu = document.getElementById('main-menu');
    const content = document.getElementById('main-menu-content');
    if (!menu || !content) return;

    const returnButton = '<button type="button" class="secondary-button" data-menu-action="home">← 메인 메뉴</button>';
    if (section === 'home') {
        const homeIdentity = (metaProgress.upgrades.sigma || 0) > 0
            ? { name: '시그마', message: '아빠의 유지는 내가 잇는... 아. 아빠다! 안녕 아빠! 나는 충전 끝났어!' }
            : { name: 'HIVE CONTROL', message: '수많은 인과를 쌓고, 세계를 구하십시오.' };
        content.innerHTML = `
            <section class="meta-overview">
                <div>
                    <div class="meta-eyebrow">${escapeHTML(homeIdentity.name)}</div>
                    <p class="meta-muted">${escapeHTML(homeIdentity.message)}</p>
                </div>
            </section>
            ${metaProgress.lastRunResult ? `<section class="meta-panel"><strong>최근 회차 · ${metaProgress.lastRunResult === 'victory' ? '전면전 승리' : '작전 종료'}</strong><p class="meta-muted">인과율 ${metaProgress.lastRunCausality}% 기준으로 회차 보상을 정산했습니다.</p></section>` : ''}
            <div class="meta-menu-actions">
                <button type="button" class="primary-button" data-menu-action="start">${metaProgress.endedRuns ? '다음 회차 시작' : '작전 개시'}</button>
                <button type="button" class="secondary-button" data-menu-action="upgrades">얼터니움 강화</button>
                <button type="button" class="secondary-button" data-menu-action="characters">인물 도감</button>
                <button type="button" class="secondary-button" data-menu-action="events">이벤트 보상 기록</button>
                <button type="button" class="secondary-button" data-menu-action="tutorial">튜토리얼</button>
                <button type="button" class="secondary-button" data-menu-action="settings">설정</button>
                <button type="button" class="secondary-button reset-menu-button" data-menu-action="reset">초회차로 초기화</button>
            </div>
            <p class="meta-muted">완료 회차 ${metaProgress.completedRuns} · 종료 회차 ${metaProgress.endedRuns}</p>
        `;
        return;
    }

    if (section === 'characters') {
        const discoveredIds = getDiscoveredCharacterIds();
        content.innerHTML = `${returnButton}<section class="meta-panel"><div class="meta-panel-header"><div><div class="meta-eyebrow">PERSONNEL ARCHIVE</div><h2>인물 도감</h2><p class="meta-muted">활성 및 미활성 인물의 등급, 소속, 전투 정보를 확인합니다.</p></div></div>${renderArchiveProgress()}${renderHeadhuntInventory()}<div class="meta-grid">${characterCatalog.map(character => renderCharacterArchiveCard(character, discoveredIds)).join('')}</div></section>`;
        return;
    }

    if (section === 'events') {
        content.innerHTML = `${returnButton}<section class="meta-panel"><div class="meta-panel-header"><div><div class="meta-eyebrow">WORLDLINE INCIDENT ARCHIVE</div><h2>이벤트 보상 기록</h2></div><span class="meta-muted">열람한 랜덤 이벤트 ${getDiscoveredRandomEvents().length}개</span></div><div class="archive-list">${renderEventArchiveCards()}</div></section>`;
    }
}

function getEffectPreview(effects = []) {
    if (!effects.length) return '직접 자원 변동 없음';
    return effects.map(effect => {
        const label = metaResourceLabels[effect.resource] || effect.resource;
        const amount = effect.amount;
        const unit = ['collapse', 'causality'].includes(effect.resource) ? '%' : '';
        return `${label} ${amount > 0 ? '+' : ''}${amount}${unit}`;
    }).join(' · ');
}

function getRandomEventArchiveKey(event) {
    return `random:${event.episode || 1}:${event.eventCategory || 'unknown'}:${event.title}`;
}

function getDiscoveredRandomEvents() {
    const discoveredKeys = new Set(metaProgress.discoveredEventKeys || []);
    // 현재 세션의 구형 열람 카운트도 이벤트 추첨과 같은 조건부 목록 순서로 연결합니다.
    Object.entries(randomEventPools[game.episode] || {}).forEach(([category, events]) => {
        const eligibleEvents = events.filter(event => !event.condition || event.condition());
        eligibleEvents.forEach((event, index) => {
            const legacyKey = `${game.episode}:${category}:${index}`;
            if (game.randomEventSeenCounts?.[legacyKey] > 0) {
                discoveredKeys.add(getRandomEventArchiveKey({ episode: game.episode, eventCategory: category, title: event.title }));
            }
        });
    });

    return Object.entries(randomEventPools).flatMap(([episode, pool]) =>
        Object.entries(pool).flatMap(([category, events]) => events
            .filter(event => discoveredKeys.has(getRandomEventArchiveKey({ episode, eventCategory: category, title: event.title })))
            .map(event => ({ episode, category, event })))
    );
}

function isRandomExplorationCharacterCandidate(character) {
    // 무작위 탐색은 지역과 활성 플래그에 관계없이 일반 로스터 전체를 대상으로 합니다.
    // 각성 전용·별도 특수 획득 전용 인물은 각각의 전용 획득 경로를 유지합니다.
    return isCharacterEpisodeUnlocked(character)
        && !character.awakeningOnly
        && !character.specialAcquisitionOnly
        && !character.directRecruitment
        && !character.nonCombat;
}

function isRandomRecruitmentCandidate(character) {
    return isRandomExplorationCharacterCandidate(character)
        || (character.directRecruitment && isNormalRecruitCandidate(character))
        || (isRecruitmentCandidate(character)
            && character.rarity === 'UR'
            && character.specialAcquisitionOnly);
}

function renderEventArchiveCards() {
    const categoryNames = { good: '굿 이벤트', neutral: '중립 이벤트', bad: '배드 이벤트' };
    const discoveredEvents = getDiscoveredRandomEvents();
    if (!discoveredEvents.length) {
        return '<div class="empty-state compact"><div class="empty-state-icon">⌕</div><h3>확인된 사건 기록이 없습니다</h3><p>랜덤 이벤트를 한 번이라도 열람하면 이곳에 기록됩니다.</p></div>';
    }
    return discoveredEvents.map(({ episode, category, event }) => {
        const archiveChoices = typeof event.buildChoices === 'function'
            ? event.buildChoices()
            : event.choices || [];
        return `
        <article class="archive-card">
            <div class="archive-tags"><span class="archive-tag">EPISODE ${escapeHTML(episode)}</span><span class="archive-tag">${categoryNames[category]}</span>${event.eventGroup ? `<span class="archive-tag">${escapeHTML(event.eventGroup)}</span>` : ''}${event.condition ? '<span class="archive-tag">조건부</span>' : ''}</div>
            <h3>${escapeHTML(event.title)}</h3>
            <p>${escapeHTML((event.body || []).join(' '))}</p>
            ${archiveChoices.map(choice => {
                const check = choice.probabilityCheck;
                const pieces = [];
                if (choice.effects?.length) pieces.push(getEffectPreview(choice.effects));
                if (check) pieces.push(`기본 성공 확률 ${check.baseChance}% (붕괴율 반영)`, `판정 비용: ${getEffectPreview(check.costs || [])}`, `성공 시: ${check.successRecruitRandomCharacter ? '무작위 인물 1명 영입' : getEffectPreview(check.successEffects || [])}`, `실패 시: ${getEffectPreview(check.failureEffects || [])}`);
                if (choice.recruitRandomCharacter) pieces.push('무작위 인물 1명 영입 판정');
                if (choice.traitCharacterSelection) pieces.push(`${characterTraitLabels[choice.traitCharacterSelection.trait]} 특성 보유 시 선택 가능 · 보상: ${getEffectPreview(choice.traitCharacterSelection.effects || []) || '자원 변동 없음'}`);
                if (choice.createActiveOperation) pieces.push(`기간 한정 ${choice.createActiveOperation.type === 'dive' ? '다이브' : '의뢰'} 작전 등록 · 발생 후 3턴 만료`);
                if (choice.discoverDiveSite) pieces.push('새로운 다이브 장소 발견');
                if (choice.turnEffect) pieces.push(`${choice.turnEffect.durationTurns}턴 지속: ${getEffectPreview(choice.turnEffect.effects)}`);
                if (choice.followUpEvent) pieces.push('후속 이벤트 발생');
                if (choice.setEventFlags) pieces.push('이후 사건 발생 조건에 영향');
                if (!pieces.length) pieces.push(choice.previewText || '추가 이벤트 판정');
                return `<div class="archive-choice"><strong>${escapeHTML(choice.label)}</strong><span>${escapeHTML(pieces.join(' / '))}</span></div>`;
            }).join('')}
        </article>
    `;
    }).join('');
}

function renderEventArchive() {
    const pageView = document.getElementById('page-view');
    if (!pageView) return;
    pageView.innerHTML = `<section class="panel"><div class="panel-header"><span class="panel-title">이벤트 보상 기록</span><span class="panel-subtitle">EVENT REWARD ARCHIVE · 열람 ${getDiscoveredRandomEvents().length}건</span></div><p class="meta-muted">한 번 이상 열람한 랜덤 이벤트만 기록됩니다.</p><div class="archive-list">${renderEventArchiveCards()}</div></section>`;
}

function renderCharacterArchive() {
    const pageView = document.getElementById('page-view');
    if (!pageView) return;
    const discoveredIds = getDiscoveredCharacterIds();
    pageView.innerHTML = `<section class="panel"><div class="panel-header"><span class="panel-title">인물 도감</span><span class="panel-subtitle">PERSONNEL DATABASE · ${characterCatalog.length}</span></div><p class="meta-muted">활성 및 미활성 인물의 등급, 소속, 전투 정보를 확인합니다.</p>${renderArchiveProgress()}${renderHeadhuntInventory()}<div class="meta-grid">${characterCatalog.map(character => renderCharacterArchiveCard(character, discoveredIds)).join('')}</div></section>`;
}

function enterEpisodeTwo() {
    if (game.episode === 2) return;
    game.episode = 2;
    if (runActive) setBgm('normal');
    game.overflow = false;
    game.episodeTwoTurns = 0;
    game.replacerThreat = false;
    game.raidEnding = false;
    batchConfirmedEvents(() => {
        confirmedEventDefinitions
            .filter(event => event.episode === 2 && Number.isFinite(event.collapseAt)
                && game.resources.collapse >= event.collapseAt)
            .sort((first, second) => first.collapseAt - second.collapseAt)
            .forEach(queueConfirmedEvent);
    });
}

function completeEpisodeOne() {
    if (!runActive || game.episode !== 1) return;
    enterEpisodeTwo();
    metaProgress.completedRuns += 1;
    saveMetaProgress();
    navigateTo('dashboard', { force: true, replaceHistory: true });
    updateUI();
    showActionToast('에피소드 2 개시', [{ label: '리플레이서 신디케이트 전면전 승리', amount: 0, unit: '' }]);
}

function resetRunState() {
    Object.keys(game).forEach(key => delete game[key]);
    Object.assign(game, JSON.parse(JSON.stringify(initialRunState)));
    confirmedEventDefinitions.splice(0, confirmedEventDefinitions.length, ...initialConfirmedEventDefinitions);

    const startResourceKeys = ['funds', 'eternium', 'reputation', 'information'];
    startResourceKeys.forEach(key => {
        game.resources[key] = Math.min(game.maxResources[key], game.resources[key] + (metaProgress.upgrades[key] || 0) * 100);
    });
    game.resources.causality = Math.min(100, (metaProgress.upgrades.hope || 0) * 5);

    if ((metaProgress.upgrades.sigma || 0) > 0) {
        const sigma = createCharacterInstance(65);
        if (sigma) game.characters.push(sigma);
    }
    if (metaProgress.pendingHeadhuntIds.length) {
        for (const id of metaProgress.pendingHeadhuntIds) {
            const recruited = createCharacterInstance(id);
            if (recruited && !isHeadhuntRarityUnlocked(recruited.rarity)) {
                metaProgress.headhuntTickets[recruited.rarity] += 1;
                continue;
            }
            if (recruited && !hasOwnedCharacterIdentity(id)) {
                game.characters.push(recruited);
                applyCharacterAcquisitionEffects(recruited);
            } else if (recruited && headhuntRarities.includes(recruited.rarity)) {
                // 대기 중 다른 강화로 이미 합류한 인물의 권은 돌려줍니다.
                metaProgress.headhuntTickets[recruited.rarity] += 1;
            }
        }
        metaProgress.pendingHeadhuntIds = [];
        saveMetaProgress();
    }
}

function beginNewRun() {
    if (runActive) return;
    const observatory = document.getElementById('worldline-observatory');
    if (observatory) { observatory.hidden = true; observatory.setAttribute('aria-hidden', 'true'); observatory.classList.remove('is-entering', 'is-leaving'); }
    resetRunState();
    runActive = true;
    setBgm('normal');
    game.characters.forEach(recordCharacterDiscovery);
    applyArchiveStartRewards();
    document.getElementById('main-menu').hidden = true;
    document.getElementById('game-shell').hidden = false;
    navigateTo('dashboard', { force: true, replaceHistory: true });
    updateUI();
    chooseStartRecruits(() => {
        const managementStartEvent = confirmedEventDefinitions.find(event => event.id === 'management-start');
        if (managementStartEvent) queueConfirmedEvent(managementStartEvent);
    });
}

function resetProgressToFirstRun() {
    const confirmed = window.confirm('얼터니움, 회차 강화, 해금 기록과 현재 진행을 모두 지우고 초회차 상태로 초기화할까요?');
    if (!confirmed) return;
    setBgm(null);

    metaProgress = JSON.parse(JSON.stringify(metaProgressDefaults));
    saveMetaProgress();
    resetRunState();
    runActive = false;

    document.querySelectorAll('.action-modal.visible').forEach(modal => {
        modal.classList.remove('visible', 'random-event', 'good-event', 'neutral-event', 'bad-event', 'combat-check-event', 'warning-event');
        modal.setAttribute('aria-hidden', 'true');
    });
    const warningOverlay = document.getElementById('raid-warning-overlay');
    warningOverlay?.classList.remove('active', 'title-phase', 'clear-phase', 'ending-out');
    if (warningOverlay) {
        warningOverlay.hidden = true;
        warningOverlay.setAttribute('aria-hidden', 'true');
    }

    document.getElementById('game-shell').hidden = true;
    document.getElementById('main-menu').hidden = false;
    const observatory = document.getElementById('worldline-observatory');
    if (observatory) { observatory.hidden = true; observatory.setAttribute('aria-hidden', 'true'); observatory.classList.remove('is-entering', 'is-leaving'); }
    navigateTo('dashboard', { force: true, replaceHistory: true });
    updateUI();
    renderMainMenu('home');
}

function purchaseMetaUpgrade(key) {
    if (!['funds', 'eternium', 'reputation', 'information', 'hope', 'sigma', 'purification'].includes(key)) return;
    const level = metaProgress.upgrades[key] || 0;
    const isGrowth = ['funds', 'eternium', 'reputation', 'information'].includes(key);
    const maxLevel = key === 'purification' ? purificationUpgradeCosts.length : isGrowth ? 5 : key === 'hope' ? 3 : 1;
    const cost = key === 'purification' ? purificationUpgradeCosts[level] : isGrowth ? 5 + level : key === 'hope' ? 8 + level : 25;
    if (observatoryBusy || level >= maxLevel || metaProgress.alterium < cost) return;
    metaProgress.alterium -= cost;
    metaProgress.upgrades[key] = level + 1;
    saveMetaProgress();
    if (!document.getElementById('worldline-observatory')?.hidden) {
        renderWorldlineObservatory();
        document.querySelector(`[data-observatory-card="${key}"]`)?.classList.add('is-upgraded');
        typeObservatoryDialogue(Boolean(metaProgress.lastRunResult));
    } else renderMainMenu('upgrades');
}

function calculateAlteriumReward(causality, purificationLevel = metaProgress.upgrades.purification || 0) {
    const level = Math.max(0, Math.min(purificationUpgradeCosts.length, Math.floor(purificationLevel)));
    return Math.max(0, Math.floor(causality * (5 + level) / 5));
}

function finishRun(result) {
    if (!runActive) return;
    setBgm(result === 'defeat' ? null : 'normal');
    const earned = calculateAlteriumReward(game.resources.causality);
    const acquiredEligibleIds = game.characters
        .filter(character => !character.generic
            && ((character.acquiredTurn || 1) > 1 || character.id === managementStartCharacterId)
            && ['N', 'R', 'SR'].includes(character.rarity))
        .map(character => character.id)
        .filter((id, index, list) => list.indexOf(id) === index);
    game.characters.forEach(recordCharacterDiscovery);
    metaProgress.alterium += earned;
    metaProgress.endedRuns += 1;
    metaProgress.archiveTicketsClaimedForRun = false;
    if (result === 'victory' && game.episode === 1) {
        metaProgress.completedRuns += 1;
        enterEpisodeTwo();
    }
    metaProgress.lastRunCharacterIds = acquiredEligibleIds;
    metaProgress.lastRunResult = result;
    metaProgress.lastRunCausality = game.resources.causality;
    metaProgress.lastRunAlterium = earned;
    metaProgress.pendingPreservedCharacterId = null;
    saveMetaProgress();

    game.pendingConfirmedEvents = [];
    game.activeConfirmedEventId = null;
    runActive = false;
    document.getElementById('main-menu').hidden = true;
    openWorldlineObservatory({ fromRun: true });
}

const tutorialSteps = [
    { title: '자원 현황', target: '.resource-section', body: '자금은 회사 운영과 인재 영입 등에 사용합니다. 이터니움은 출격에, 정보는 기술해금과 각성에 사용합니다. 평판이 높을수록 고등급 인재 영입에 유리합니다. 자원 위에 마우스를 올리면 설명을 볼 수 있습니다.' },
    { title: '인재 영입', target: '[onclick="handleAction(\'recruitment\')"]', body: '인재 영입에서 지역을 선택하고 자금을 사용해 인물을 영입합니다. 정보 수집으로 지역 인재를 발견할 수도 있습니다.' },
    { title: '기술해금', target: '.technology-action-button', body: '정보를 소모해 기술을 해금합니다. 해금에는 3턴이 걸리며, 기술 수준은 전투력과 각성 조건에 영향을 줍니다.' },
    { title: '출격', target: '[onclick="handleAction(\'sortie\')"]', body: '조직 관리에서 전대를 편성한 뒤 출격을 선택합니다. 다이브, 의뢰, 방호 작전의 비용과 권장 전투력을 확인하십시오.' },
    { title: '인물 관리와 각성', target: '[data-page="characters"]', body: '인물 관리에서 인물을 선택해 각성 조건을 확인합니다. 조건을 충족하면 각성 버튼으로 각성할 수 있습니다.' },
    { title: '인과율과 붕괴 위험도', target: '.causality-panel, .collapse-panel', body: '인과율은 세계선의 가능성을 나타내며 회차 정산에 영향을 줍니다. 붕괴 위험도가 높아지면 고정 메인 이벤트가 발생합니다. 상황실에서 두 수치를 확인하십시오.' }
];

function updateTutorialHighlights() {
    const layer = document.querySelector('.tutorial-highlights');
    const modal = document.getElementById('tutorial-modal');
    if (!layer || !modal?.classList.contains('visible')) return;
    layer.replaceChildren();
    document.querySelectorAll(tutorialSteps[tutorialStepIndex].target).forEach(target => {
        const rect = target.getBoundingClientRect();
        if (!rect.width || !rect.height || rect.bottom <= 0 || rect.top >= innerHeight) return;
        const box = document.createElement('div');
        box.style.cssText = `left:${rect.left}px;top:${rect.top}px;width:${rect.width}px;height:${rect.height}px`;
        layer.append(box);
    });
}
window.addEventListener('resize', updateTutorialHighlights);
window.addEventListener('scroll', updateTutorialHighlights, true);

function renderTutorialStep() {
    const step = tutorialSteps[tutorialStepIndex];
    const modal = document.getElementById('tutorial-modal');
    if (!step || !modal) return;
    document.getElementById('tutorial-progress').textContent = `BRIEFING ${String(tutorialStepIndex + 1).padStart(2, '0')} / ${String(tutorialSteps.length).padStart(2, '0')}`;
    document.getElementById('tutorial-title').textContent = step.title;
    document.getElementById('tutorial-body').innerHTML = `<p>${escapeHTML(step.body)}</p>`;
    document.getElementById('tutorial-prev').disabled = tutorialStepIndex === 0;
    document.getElementById('tutorial-next').textContent = tutorialStepIndex === tutorialSteps.length - 1 ? '완료' : '다음';
    modal.classList.add('visible');
    modal.setAttribute('aria-hidden', 'false');
    const target = document.querySelector(step.target);
    target?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    updateTutorialHighlights();
    requestAnimationFrame(updateTutorialHighlights);
}

function openTutorial() {
    tutorialStepIndex = 0;
    renderTutorialStep();
}

function closeTutorial() {
    const modal = document.getElementById('tutorial-modal');
    modal?.classList.remove('visible');
    modal?.setAttribute('aria-hidden', 'true');
    metaProgress.tutorialSeen = true;
    saveMetaProgress();
}

document.getElementById('main-menu-content')?.addEventListener('click', event => {
    const button = event.target.closest('[data-menu-action], [data-meta-upgrade]');
    if (!button) return;
    if (button.dataset.menuAction === 'home') renderMainMenu('home');
    if (button.dataset.menuAction === 'start') beginNewRun();
    if (button.dataset.menuAction === 'upgrades') renderMainMenu('upgrades');
    if (button.dataset.menuAction === 'characters') renderMainMenu('characters');
    if (button.dataset.menuAction === 'events') renderMainMenu('events');
    if (button.dataset.menuAction === 'tutorial') openTutorial();
    if (button.dataset.menuAction === 'settings') openAudioSettings();
    if (button.dataset.menuAction === 'reset') resetProgressToFirstRun();
    if (button.dataset.metaUpgrade) purchaseMetaUpgrade(button.dataset.metaUpgrade);
});

document.getElementById('observatory-content')?.addEventListener('click', event => {
    const button = event.target.closest('[data-observatory-action], [data-meta-upgrade], [data-buy-headhunt]');
    if (!button || observatoryBusy) return;
    if (button.dataset.observatoryAction === 'close') closeWorldlineObservatory();
    if (button.dataset.observatoryAction === 'start') startNextWorldline();
    if (button.dataset.metaUpgrade) purchaseMetaUpgrade(button.dataset.metaUpgrade);
    if (button.dataset.buyHeadhunt) buyHeadhuntTicket(button.dataset.buyHeadhunt);
});

document.addEventListener('click', event => {
    const designated = event.target.closest('[data-designated-recruit]');
    if (designated && !designated.disabled) {
        designatedRecruit(Number(designated.dataset.designatedRecruit));
        return;
    }
    const headhunt = event.target.closest('[data-use-headhunt]');
    if (headhunt && !headhunt.disabled) {
        useHeadhuntTicket(Number(headhunt.dataset.useHeadhunt));
        return;
    }
    if (event.target.closest('[data-settle-run]') && runActive && game.episode === 2
        && !game.raidEnding && !blockForUnresolvedFixedEvent()
        && window.confirm('현재 회차를 종료하고 인과율을 얼터니움으로 정산할까요?')) {
        finishRun('victory');
    }
});

document.getElementById('tutorial-prev')?.addEventListener('click', () => {
    tutorialStepIndex = Math.max(0, tutorialStepIndex - 1);
    renderTutorialStep();
});
document.getElementById('tutorial-next')?.addEventListener('click', () => {
    if (tutorialStepIndex >= tutorialSteps.length - 1) closeTutorial();
    else { tutorialStepIndex += 1; renderTutorialStep(); }
});
document.getElementById('tutorial-skip')?.addEventListener('click', closeTutorial);

// 게임 초기화
// ========================================

if (refreshArchiveUnlocks()) saveMetaProgress();
updateUI();
renderMainMenu('home');
