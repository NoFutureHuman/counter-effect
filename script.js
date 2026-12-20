// ========================================
// 게임 상태 관리
// ========================================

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
    { level: 1, rank: 'E', requiredPower: 300, multiplier: 1.0 },
    { level: 2, rank: 'D', requiredPower: 600, multiplier: 1.2 },
    { level: 3, rank: 'C', requiredPower: 900, multiplier: 1.5 },
    { level: 4, rank: 'B', requiredPower: 1200, multiplier: 1.8 },
    { level: 5, rank: 'A', requiredPower: 1500, multiplier: 2.1 },
    { level: 6, rank: 'S', requiredPower: 2000, multiplier: 2.5 }
];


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
            '에피소드 2 진입 후 세계선 안정화 한계에 도달했습니다.',
            '관리국 대응 체계에 오버플로우가 발생했습니다.',
            '세계선의 변동이 증가하고 있습니다. 대비가 필요합니다.'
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
            requiredPower: 750,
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
            '가능한 한 빠른 시일 내에 위협 요인의 해결을 권고합니다.'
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
            requiredPower: 700,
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
            '최대 4개 부대 기용 가능 · 권장 전투력 도합 3000',
            '1차전 승리 후에는 2차전과 최종전이 중단 없이 연달아 진행됩니다.'
        ],
        combatCheck: {
            requiredPower: 3000,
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
            '최대 2개 부대 기용 가능 · 권장 전투력 도합 2500',
            '연전이 진행 중입니다. 이 전투를 건너뛰거나 취소할 수 없습니다.'
        ],
        combatCheck: {
            requiredPower: 2500,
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
            '최대 1개 부대 기용 가능 · 권장 전투력 도합 2000',
            '전투에서 패배하면 즉시 게임 오버입니다.'
        ],
        combatCheck: {
            requiredPower: 2000,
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

function applyCharacterAcquisitionEffects(character) {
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
        hushinWings.innerHTML = `
            <svg viewBox="0 0 160 46" fill="none">
                <g class="hushin-wing-left">
                    <path d="M76 29C54 29 30 20 7 3c5 12 13 21 26 27l-9-2c11 9 27 13 46 10Z"/>
                    <path d="M66 31C48 29 33 22 18 13M57 34C43 32 34 28 29 24M47 36l-11-5"/>
                </g>
                <g transform="translate(160 0) scale(-1 1)"><g class="hushin-wing-right">
                    <path d="M76 29C54 29 30 20 7 3c5 12 13 21 26 27l-9-2c11 9 27 13 46 10Z"/>
                    <path d="M66 31C48 29 33 22 18 13M57 34C43 32 34 28 29 24M47 36l-11-5"/>
                </g></g>
                <path class="hushin-wing-core" d="m80 22 5 10-5 9-5-9Z"/>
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
        playQliphothSequence().then(() => {
            showConfirmedEvent(event);
            document.querySelector('#confirmed-event-modal .confirmed-event-actions button')?.focus({ preventScroll: true });
        });
        return;
    }
    if (game.episode === 1 && event.id === 'replacer-syndicate-war-first' && !game.raidWarningPlayed) {
        game.raidWarningPlayed = true;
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
    bodyElement.innerHTML = event.body
        .map(paragraph => `<p>${escapeHTML(paragraph)}</p>`)
        .join('');
    modal.classList.add('visible');
    modal.setAttribute('aria-hidden', 'false');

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
                        && !game.characters.some(person => person.id === character.id)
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
        && !game.characters.some(person => person.id === character.id)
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
        && !game.characters.some(person => person.id === character.id)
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
            && !game.characters.some(person => person.id === character.id)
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
        !game.characters.some(person => person.id === character.id)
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
                            <span>자금 <strong class="negative" data-sortie-preview="funds" data-base-amount="-30">-30</strong></span>
                            <span>이터니움 <strong class="negative" data-sortie-preview="eternium" data-base-amount="-30">-30</strong></span>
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
                                <span>권장 전투력 <strong>${operation.requiredPower}</strong></span>
                                <span>자원 배율 <strong>${operation.multiplier.toFixed(1)}배</strong></span>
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
        && !game.characters.some(person => person.id === character.id)
    );
    const boostedSpecialTargets = game.recruitmentBoostItems
        .filter(item => item.region === regionId && item.targetId !== null)
        .map(item => characterCatalog.find(character => character.id === item.targetId))
        .filter(character => character && character.specialAcquisitionOnly
            && !game.characters.some(person => person.id === character.id));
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
                            && !game.characters.some(person => person.id === targetDefinition.id);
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
        card?.querySelectorAll('[data-sortie-preview]').forEach(value => {
            const amount = Math.round(Number(value.dataset.baseAmount) * multiplier);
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
            && !game.characters.some(person => person.id === character.id)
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
                && !game.characters.some(person => person.id === character.id)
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
                && !game.characters.some(person => person.id === character.id)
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
    const rewardMultiplier = isUnknownDive ? 2 : 1;
    const multiplier = isDive ? (isUnknownDive ? difficulty.multiplier : followDifficulty.multiplier) : followDifficulty.multiplier;
    const followCosts = isUnknownDive
        ? { funds: 75 }
        : Object.fromEntries(Object.entries(costs).map(([resource, amount]) => [resource, Math.round(amount * multiplier)]));
    const followRewards = isUnknownDive
        ? { eternium: 250, information: 50 }
        : Object.fromEntries(Object.entries(rewards).map(([resource, amount]) => [resource, Math.round(amount * multiplier)]));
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
                `진입 비용: 자금 -75 · 성공 보상: 이터니움 +250, 정보 +50 · 특성 추가 보상 ${rewardMultiplier}배.`,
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
                    ? `비용 ${costPreview} · 성공 보상 ${rewardPreview} · 특성 추가 보상 2배 · 성공 ${anomalySuccessChance}%, 성공 후 대성공 30%`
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
    const scaledCosts = Object.fromEntries(Object.entries(operation.costs).map(([resource, amount]) => [resource, Math.round(amount * multiplier)]));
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
    if (runActive && (!isCharacterEpisodeUnlocked(character) || game.characters.some(person => person.id === id))) return;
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
    const owned = runActive && game.characters.some(person => person.id === character.id);
    const pending = metaProgress.pendingHeadhuntIds.includes(character.id);
    const startMember = !runActive && (initialCharacterIds.includes(character.id)
        || character.id === managementStartCharacterId || (character.id === 65 && metaProgress.upgrades.sigma));
    const locked = runActive && !isCharacterEpisodeUnlocked(character);
    const tickets = metaProgress.headhuntTickets[character.rarity] || 0;
    const headhunt = character.awakeningOnly ? '<p>각성으로만 획득할 수 있습니다.</p>'
        : !isHeadhuntEligible(character) ? '<p>에피소드 3 클리어 후 UR 헤드헌팅이 개방될 예정입니다.</p>'
        : `<button type="button" class="secondary-button" data-use-headhunt="${character.id}" ${owned || pending || startMember || locked || !tickets ? 'disabled' : ''}>
            ${owned ? '현재 합류 중' : pending ? '다음 회차 합류 예정' : startMember ? '시작 시 합류' : locked ? '2부 개방 후 영입 가능' : !tickets ? '헤드헌팅 권 부족' : '헤드헌팅 권 사용'}</button>`;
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
            if (recruited && !game.characters.some(character => character.id === id)) {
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
    { title: '상황실과 세계선 상태', body: '상황실에서 인과율과 붕괴 위험도, 자원과 현재 발생한 사건을 확인합니다. 회차 종료 시 현재 인과율에 정화력 배율을 적용한 얼터니움을 얻습니다.' },
    { title: '관리자 행동과 턴', body: '회사 운영, 정보 수집, 인재 영입은 턴을 진행합니다. 턴마다 50% 확률로 랜덤 이벤트 발생 여부를 판정하며, 오버클럭 이후에는 발생 확률이 매턴 5%p씩 높아집니다. 고정 메인 이벤트가 미해결이면 턴 진행 행동이 제한됩니다.' },
    { title: '인물 정보와 영입', body: '인물 관리에서 현재 관할 인물과 각성 상태를 확인합니다. 인물 도감은 영입 가능 여부와 별개로 등급, 소속, 전투력 정보를 보여줍니다.' },
    { title: '전대 편성', body: '조직 관리에서 인물을 전대에 배치합니다. 같은 소속 인물 시너지와 전대 효과를 확인하고 출격 인원을 준비하십시오.' },
    { title: '출격 작전', body: '작전 난이도와 권장 전투력, 실패·성공·대성공 확률 및 비용을 확인한 뒤 출격합니다. 작전 기록의 기간 한정 의뢰와 다이브는 발생 후 3턴이 지나면 만료됩니다.' },
    { title: '사건 기록과 선택지', body: '사건 기록에서 랜덤 이벤트의 선택지와 예상 보상을 언제든 확인할 수 있습니다. 붕괴율이 높아질수록 배드 이벤트 확률과 위험이 커집니다.' }
];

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
