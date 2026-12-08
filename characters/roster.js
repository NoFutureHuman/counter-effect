// 테라사이드(하) Act 1 공개 시기(2020-04)를 기준으로 관리하는 인물 카탈로그.
// enabled가 false인 인물은 이름과 등급을 숨기고 영입에서도 제외합니다.
const characterCatalog = [
    { id: 1, name: '힐데', rarity: 'SR', enabled: true },
    { id: 2, name: '주시윤', rarity: 'SR', enabled: true },
    { id: 3, name: '유미나', rarity: 'SR', enabled: false },
    { id: 4, name: '이수연', rarity: 'SSR', enabled: true },
    { id: 5, name: '강소영', rarity: 'SR', enabled: false },
    { id: 6, name: '신지아', rarity: 'SSR', enabled: false },
    { id: 7, name: '가은', rarity: 'SSR', enabled: false },
    { id: 8, name: '루미', rarity: 'SSR', enabled: false },
    { id: 9, name: '최이나', rarity: 'SR', enabled: false },
    { id: 10, name: '린 시엔', rarity: 'SR', enabled: false },
    { id: 11, name: '샤오린', rarity: 'SSR', enabled: false },
    { id: 12, name: '실비아 레나 쿠퍼', rarity: 'SR', enabled: false },
    { id: 14, name: '주시영', rarity: 'SSR', enabled: false },
    { id: 15, name: '카린 웡', rarity: 'SSR', enabled: false },
    { id: 16, name: '서윤', rarity: 'SSR', enabled: false },
    { id: 17, name: '엘리자베스 팬드래건', rarity: 'SSR', enabled: false },
    { id: 18, name: '김소빈', rarity: 'SR', enabled: false },
    { id: 19, name: '나유빈', rarity: 'SSR', enabled: false },
    { id: 20, name: '제이크 워커', rarity: 'SR', enabled: false },
    { id: 21, name: '알렉스', rarity: 'SSR', enabled: false },
    { id: 22, name: '라이언 페리어', rarity: 'SR', enabled: false },
    { id: 23, name: '클로디아 넬슨', rarity: 'R', enabled: false },
    { id: 24, name: '양하림', rarity: 'SSR', enabled: false },
    { id: 25, name: '에디 피셔', rarity: 'SR', enabled: false },
    { id: 26, name: '도미닉 킹 레지날드', rarity: 'SSR', enabled: false },
    { id: 27, name: '마리아 안토노프', rarity: 'SSR', enabled: false },
    { id: 28, name: '류드밀라', rarity: 'SSR', enabled: false },
    { id: 29, name: '오르카', rarity: 'SSR', enabled: false },
    { id: 30, name: '존 메이슨', rarity: 'SSR', enabled: false },
    { id: 31, name: '카일 웡', rarity: 'SSR', enabled: false },
    { id: 32, name: '아이리', rarity: 'R', enabled: false },
    { id: 34, name: '에이미 퍼스트윙', rarity: 'UR', enabled: false, awakened: true, awakeningOnly: true, passives: { fundsPerTurn: 5, enemyPowerMultiplier: 0.9 }, passiveDescription: '에이미 퍼스트윙이 편성된 전대는 전투 시 적 전투력이 10% 감소합니다. 자금이 매턴 5 증가합니다.' },
    { id: 35, name: '모네', rarity: 'SR', enabled: false },
    { id: 37, name: '각성 힐데', rarity: 'UR', enabled: false, awakened: true, awakeningOnly: true, onAcquire: { causality: 2 }, passives: { battleLossProtection: 1, revertsToId: 1 }, passiveDescription: '각성 시 인과율 +2%. 메인스토리를 제외한 전투 패배를 1회 막습니다. 효과가 발동하면 일반 힐데로 돌아가며 재각성할 수 없습니다.' },
    { id: 38, name: '각성 유미나', rarity: 'UR', enabled: false, awakened: true, awakeningOnly: true, combatMultiplier: 1.5, onAcquire: { causality: 1, collapse: -3 }, passiveDescription: '각성 시 인과율 +1%, 붕괴율 -3%. 전투력 1.5배.' },
    { id: 41, name: '니나', rarity: 'N', enabled: false },
    { id: 42, name: '마야', rarity: 'N', enabled: false },
    { id: 43, name: '최강산', rarity: 'N', enabled: false },
    { id: 44, name: '리 더포', rarity: 'N', enabled: false },
    { id: 45, name: '이민서', rarity: 'R', enabled: false },
    { id: 46, name: '이진', rarity: 'R', enabled: false },
    { id: 47, name: '히로세 아키', rarity: 'R', enabled: false },
    { id: 49, name: '유진', rarity: 'SR', enabled: false },
    { id: 50, name: '제시카 그린', rarity: 'R', enabled: false },
    { id: 51, name: '보미', rarity: 'R', enabled: false },
    { id: 52, name: '에스테로사', rarity: 'SSR', enabled: false },
    { id: 53, name: '시엘', rarity: 'SSR', enabled: false },
    { id: 54, name: '미리네(일반)', rarity: 'SSR', enabled: false },
    { id: 55, name: '관리국 검사', rarity: 'SSR', enabled: false },
    { id: 56, name: '제인 도우', rarity: 'SSR', enabled: false },
    { id: 57, name: '옌 싱 란체스터', rarity: 'SSR', enabled: false },
    { id: 58, name: '이유미', rarity: 'SSR', enabled: false },
    { id: 59, name: '스트롱홀드', rarity: 'SSR', enabled: false },
    { id: 60, name: '진보라', rarity: 'SSR', enabled: false },
    { id: 61, name: '리타 아르세니코', rarity: 'SSR', enabled: false },
    { id: 62, name: '미카 스타', rarity: 'SSR', enabled: false },
    { id: 63, name: '론 리', rarity: 'SSR', enabled: false },
    { id: 64, name: '이디스 트윈즈', rarity: 'SSR', enabled: false },
    { id: 65, name: '시그마', rarity: 'SSR', enabled: true, concealUntilAcquired: true, nonCombat: true, specialAcquisitionOnly: true, specialAcquisition: { region: 'random', chance: 0.05 }, onAcquire: { causality: 1 }, passives: { fundsPerTurn: -10, eterniumPerTurn: -10, informationPerTurn: 50 }, passiveDescription: '전대 편성이 불가능합니다. 획득 시 인과율 +1%. 매턴 자금과 이터니움 -10, 정보 +50.' },
    { id: 66, name: '로이 버넷', rarity: 'SR', enabled: false },
    { id: 67, name: '리브 앨런', rarity: 'SR', enabled: false },
    { id: 68, name: '예고르', rarity: 'SR', enabled: false },
    { id: 69, name: '피스키퍼', rarity: 'SR', enabled: false },
    { id: 70, name: '스카우트', rarity: 'SR', enabled: false },
    { id: 71, name: '무반동 포병', rarity: 'SR', enabled: false },
    { id: 72, name: '관리국 방패병', rarity: 'SR', enabled: true, concealUntilAcquired: true, unitType: 'soldier' },
    { id: 73, name: '베네딕트 콘스탄틴', rarity: 'SR', enabled: false },
    { id: 74, name: '대시', rarity: 'SR', enabled: false },
    { id: 75, name: '미야', rarity: 'SR', enabled: false },
    { id: 76, name: '스위퍼', rarity: 'SR', enabled: false },
    { id: 77, name: '에리어스 에스퀘데', rarity: 'SR', enabled: false },
    { id: 78, name: '가브리엘 준 더 비셔스브레이커', rarity: 'SR', enabled: false },
    { id: 79, name: '박현수', rarity: 'R', enabled: false },
    { id: 80, name: '오세롬', rarity: 'R', enabled: false },
    { id: 81, name: '에이미 스트릭랜드', rarity: 'R', enabled: false },
    { id: 82, name: '조호진', rarity: 'R', enabled: false },
    { id: 83, name: '새디어스 모건', rarity: 'R', enabled: false },
    { id: 84, name: '양한솔', rarity: 'R', enabled: false },
    { id: 85, name: '토미 더 다이하드', rarity: 'R', enabled: false },
    { id: 86, name: '찰리 록우드', rarity: 'R', enabled: false },
    { id: 87, name: '피오네 로웰', rarity: 'R', enabled: false },
    { id: 88, name: '김철수', rarity: 'R', enabled: false },
    { id: 89, name: '김초원', rarity: 'R', enabled: false },
    { id: 90, name: '제나', rarity: 'N', enabled: false },
    { id: 91, name: '심소미', rarity: 'N', enabled: false },
    { id: 92, name: '각성 서윤', rarity: 'UR', enabled: false, awakened: true, awakeningOnly: true, bossCombatMultiplier: 2, passiveDescription: '메인스토리 보스전에서 전투력이 2배가 됩니다.' },
    { id: 93, name: '각성 나유빈', rarity: 'UR', enabled: false, awakened: true, awakeningOnly: true, passives: { badEventChanceBonus: 10, eventResourceMultiplier: 1.3 }, passiveDescription: '배드 이벤트 확률이 10%p 상승합니다. 이벤트에서 얻는 자원이 1.3배가 됩니다.' },
    { id: 94, name: '엘리스 브레이드우드', rarity: 'UR', enabled: true, concealUntilAcquired: true, specialAcquisitionOnly: true, specialAcquisition: { region: 'random', chance: 0.01 }, onAcquire: { causality: 2 }, passives: { fundsPerTurn: 10 }, passiveDescription: '획득 시 인과율 +2%. 매턴 자금 +10.' },
    { id: 95, name: '연화', rarity: 'UR', enabled: true, concealUntilAcquired: true, specialAcquisitionOnly: true, specialAcquisition: { region: 'ground-one', chance: 0.01 }, passives: { seosengPowerMultiplier: 1.2, jooShiyoonPowerMultiplier: 1.2 }, passiveDescription: '같은 전대의 서생과 모든 주시윤 전투력이 1.2배가 됩니다.' },
    { id: 96, name: '이지수', rarity: 'UR', enabled: true, concealUntilAcquired: true, specialAcquisitionOnly: true, specialAcquisition: { region: 'random', chance: 0.01 }, passives: { fundsPerTurn: 15 }, passiveDescription: '매턴 자금 +15.' },
    { id: 97, name: '터미네이터', rarity: 'SSR', enabled: false },
    { id: 98, name: '신디 루퍼', rarity: 'R', enabled: false },
    { id: 99, name: '채리엇', rarity: 'R', enabled: false },
    { id: 100, name: '제압병', rarity: 'R', enabled: false },
    { id: 101, name: '어설트 트루퍼', rarity: 'R', enabled: false },
    { id: 102, name: '유탄소총병', rarity: 'R', enabled: false },
    { id: 103, name: '스팅어 대공포병', rarity: 'R', enabled: false },
    { id: 104, name: '아이언사이드', rarity: 'R', enabled: false },
    { id: 105, name: '박격포 공격대', rarity: 'R', enabled: false },
    { id: 106, name: '소총병', rarity: 'N', enabled: false },
    { id: 107, name: '방패병', rarity: 'N', enabled: false },
    { id: 108, name: '부동저격병', rarity: 'N', enabled: false },
    { id: 109, name: '저격병', rarity: 'N', enabled: false },
    { id: 110, name: '관리국 총병', rarity: 'SR', enabled: true, concealUntilAcquired: true, unitType: 'soldier' }
];

// 인물 분류와 자질 데이터. 자질은 추후 추가 판정에 활용할 수 있도록 저장하며,
// 현재는 인물 상세 정보와 도감에 표시만 합니다.
const characterTraitAssignments = {};
function assignCharacterTraits(personnelType, entries) {
    entries.forEach(([id, ...traits]) => {
        characterTraitAssignments[id] = { personnelType, traits };
    });
}

assignCharacterTraits('counter', [
    [38, 'combat'], [94, 'combat', 'command'], [92, 'combat', 'command', 'negotiation'],
    [95, 'combat', 'insight'], [93, 'combat', 'command', 'insight', 'negotiation'],
    [37, 'combat', 'command', 'insight'], [96, 'combat', 'insight'], [34, 'combat', 'insight', 'negotiation'],
    [29, 'combat'], [52, 'combat', 'command'], [14, 'combat', 'insight'], [53, 'combat', 'insight'],
    [54, 'combat'], [4, 'insight', 'negotiation'], [21, 'combat', 'insight', 'negotiation'],
    [7, 'insight', 'negotiation'], [19, 'combat', 'insight'], [6, 'command', 'negotiation'],
    [57, 'command', 'negotiation'], [31, 'insight', 'command'], [16, 'command', 'negotiation'],
    [58, 'command', 'negotiation'], [11, 'combat', 'insight'], [28, 'combat', 'command'],
    [15, 'insight', 'command'], [60, 'insight', 'negotiation'], [24, 'insight', 'negotiation'],
    [61, 'combat', 'negotiation'], [62, 'combat', 'negotiation'], [63, 'negotiation'], [8, 'combat'],
    [27, 'combat', 'insight', 'negotiation'], [64, 'insight', 'negotiation'],
    [66, 'insight', 'negotiation'], [67, 'combat'], [20, 'combat', 'insight'], [10, 'negotiation'],
    [49, 'combat'], [1, 'combat', 'insight'], [2, 'combat', 'insight'], [3, 'combat'], [35, 'insight'],
    [22, 'command', 'insight'], [73, 'combat', 'insight'], [74, 'negotiation'], [75, 'negotiation'],
    [12, 'insight', 'command'], [46, 'insight', 'command'], [77, 'insight', 'negotiation'],
    [9, 'command', 'negotiation'], [78, 'combat'],
    [79, 'combat'], [80, 'insight'], [81, 'insight'], [82, 'negotiation'], [84, 'combat'],
    [32, 'negotiation'], [87, 'combat'], [47, 'negotiation'], [88, 'combat'], [89, 'combat'],
    [45, 'negotiation'], [23, 'negotiation'],
    [90, 'combat'], [41, 'combat'], [43, 'combat'], [44, 'combat'], [42, 'combat'], [91, 'combat']
]);

assignCharacterTraits('soldier', [
    [97, 'combat', 'command'], [55, 'combat', 'command'], [56, 'negotiation'], [5, 'insight', 'negotiation'],
    [30, 'negotiation'], [59, 'combat', 'command'], [25, 'command', 'negotiation'],
    [69, 'combat'], [70, 'combat'], [71, 'combat'], [110, 'insight'], [72, 'combat'],
    [50, 'combat'], [99, 'combat'], [100, 'combat'], [101, 'combat'], [102, 'combat'],
    [85, 'command'], [86, 'command'], [103, 'combat'], [104, 'combat'], [105, 'combat'],
    [106, 'combat'], [107, 'combat'], [108, 'combat'], [109, 'combat']
]);

assignCharacterTraits('mechanic', [[65, 'insight', 'negotiation']]);

const characterTraitRankAssignments = {
    38: { combat: 'S' }, 94: { combat: 'A', command: 'C' }, 92: { combat: 'C', command: 'A', negotiation: 'B' },
    95: { combat: 'A', insight: 'A' }, 93: { combat: 'B', command: 'B', insight: 'B', negotiation: 'B' },
    37: { combat: 'B', command: 'B', insight: 'B' }, 96: { combat: 'A', insight: 'S' },
    34: { combat: 'B', insight: 'A', negotiation: 'A' },
    29: { combat: 'S' }, 52: { combat: 'A', command: 'B' }, 14: { combat: 'A', insight: 'B' },
    53: { combat: 'B', insight: 'C' }, 54: { combat: 'B' }, 97: { combat: 'C', command: 'B' },
    4: { insight: 'B', negotiation: 'B' }, 55: { combat: 'C', command: 'B' }, 56: { negotiation: 'B' },
    57: { command: 'B', negotiation: 'B' }, 21: { combat: 'B', insight: 'S', negotiation: 'B' },
    7: { insight: 'B', negotiation: 'C' }, 5: { insight: 'A', negotiation: 'B' }, 30: { negotiation: 'B' },
    19: { combat: 'A', insight: 'A' }, 6: { command: 'B', negotiation: 'A' }, 17: { command: 'A', negotiation: 'A' },
    31: { insight: 'A', command: 'B' }, 16: { command: 'A', negotiation: 'A' }, 58: { command: 'C', negotiation: 'B' },
    59: { combat: 'B', command: 'C' }, 11: { combat: 'A', insight: 'C' }, 28: { combat: 'A', command: 'A' },
    15: { insight: 'B', command: 'B' }, 60: { insight: 'B', negotiation: 'C' }, 24: { insight: 'B', negotiation: 'B' },
    61: { combat: 'B', negotiation: 'B' }, 62: { combat: 'B', negotiation: 'B' }, 63: { negotiation: 'B' },
    8: { combat: 'B' }, 27: { combat: 'C', insight: 'B', command: 'S' }, 64: { insight: 'B', negotiation: 'B' },
    65: { insight: 'A', negotiation: 'A' },
    66: { insight: 'C', negotiation: 'C' }, 67: { combat: 'B' }, 20: { combat: 'A', insight: 'B' },
    10: { negotiation: 'B' }, 49: { combat: 'B' }, 1: { combat: 'A', insight: 'C' }, 25: { command: 'C', negotiation: 'B' },
    69: { combat: 'B' }, 70: { combat: 'B' }, 18: { combat: 'B' }, 71: { combat: 'B' },
    2: { combat: 'A', insight: 'B' }, 3: { combat: 'A' }, 35: { insight: 'B' }, 110: { insight: 'B' },
    72: { combat: 'B' }, 22: { command: 'B', insight: 'C' }, 73: { combat: 'C', insight: 'C' },
    74: { negotiation: 'B' }, 75: { negotiation: 'B' }, 12: { insight: 'B', command: 'C' }, 76: { combat: 'B' },
    46: { insight: 'C', command: 'B' }, 77: { insight: 'C', negotiation: 'C' }, 9: { command: 'C', negotiation: 'C' },
    78: { combat: 'B' },
    51: { negotiation: 'C' }, 50: { combat: 'C' }, 79: { combat: 'C' }, 80: { insight: 'C' },
    81: { insight: 'B' }, 98: { combat: 'C' }, 99: { combat: 'C' }, 100: { combat: 'C' },
    82: { negotiation: 'C' }, 83: { command: 'B' }, 84: { combat: 'C' }, 101: { combat: 'C' },
    102: { combat: 'C' }, 85: { command: 'C' }, 86: { command: 'C' }, 32: { negotiation: 'C' },
    87: { combat: 'C' }, 47: { negotiation: 'C' }, 88: { combat: 'C' }, 89: { combat: 'C' },
    103: { combat: 'C' }, 104: { combat: 'C' }, 45: { negotiation: 'C' }, 23: { negotiation: 'B' },
    105: { combat: 'C' },
    90: { combat: 'D' }, 41: { combat: 'D' }, 106: { combat: 'D' }, 43: { combat: 'D' },
    44: { combat: 'D' }, 107: { combat: 'D' }, 42: { combat: 'D' }, 108: { combat: 'D' },
    109: { combat: 'D' }, 91: { combat: 'D' }
};

const characterTraitRankValues = { D: 20, C: 40, B: 60, A: 80, S: 100 };
Object.entries(characterTraitRankAssignments).forEach(([id, ranks]) => {
    const profile = characterTraitAssignments[id];
    if (!profile) return;
    profile.traitRanks = ranks;
    profile.traitScores = Object.fromEntries(Object.entries(ranks).map(([trait, rank]) => [
        trait,
        characterTraitRankValues[rank]
    ]));
});

characterCatalog.forEach(character => {
    const profile = characterTraitAssignments[character.id];
    if (profile) Object.assign(character, profile);
});

// 해당 지역과 근교에 거점을 둔 인물만 지정합니다.
// region이 없거나 null인 인물은 무작위 탐색으로만 만날 수 있습니다.
const characterRegionAssignments = {
    1: 'ground-one', 2: 'ground-one', 3: 'ground-one', 4: 'ground-one',
    5: 'ground-one', 6: 'ground-one', 7: 'charade', 8: 'ground-one', 9: 'ground-one',
    10: 'ground-one', 11: 'ground-one', 12: 'chamber', 14: 'random', 15: 'random',
    16: 'ground-one', 17: 'charade', 18: 'ground-one', 19: 'random', 20: 'chamber',
    21: 'random', 22: 'charade', 23: 'campamento', 24: 'ground-one', 25: 'ground-one',
    26: 'random', 27: 'chamber', 28: 'random', 29: 'ground-one', 30: 'chamber',
    31: 'random', 32: 'ground-one', 33: 'random', 35: 'front-bay', 41: 'charade',
    42: 'charade', 43: 'random', 44: 'charade', 45: 'random', 46: 'ground-one',
    47: 'random', 48: 'random', 49: 'ground-one', 50: 'ground-one', 51: 'ground-one',
    52: 'charade', 53: 'ground-one', 54: 'campamento', 55: 'random', 56: 'chamber',
    57: 'ground-one', 58: 'ground-one', 59: 'random', 60: 'ground-one', 61: 'charade',
    62: 'ground-one', 63: 'random', 64: 'ground-one', 65: 'random', 66: 'charade',
    67: 'charade', 68: 'random', 69: 'random', 70: 'random', 71: 'random',
    72: 'random', 73: 'campamento', 74: 'charade', 75: 'ground-one', 76: 'random',
    77: 'charade', 78: 'ground-one', 79: 'ground-one', 80: 'ground-one', 81: 'ground-one',
    82: 'ground-one', 83: 'charade', 84: 'charade', 85: 'ground-one', 86: 'ground-one',
    87: 'charade', 88: 'random', 89: 'ground-one', 90: 'ground-one', 91: 'random',
    94: 'random', 95: 'ground-one', 96: 'random', 97: 'random', 98: 'campamento',
    99: 'random', 100: 'random', 101: 'random', 102: 'random', 103: 'random',
    104: 'random', 105: 'random', 106: 'random', 107: 'random', 108: 'random', 109: 'random', 110: 'random'
};

// 해당 스쿼드의 네임드 인물을 한 전대에 편성하면 소속 효과가 적용됩니다.
// 메이즈 전대 효과의 보유자는 알렉스와 류드밀라이며, 솔저 유닛은 효과를 받는 대상입니다.
const characterSquadAssignments = {
    1: '펜릴 소대', 2: '펜릴 소대', 3: '펜릴 소대', 37: '펜릴 소대', 38: '펜릴 소대',
    7: '하트 베리', 8: '하트 베리', 9: '하트 베리', 51: '하트 베리',
    11: '알트 소대', 16: '알트 소대', 18: '알트 소대', 49: '알트 소대', 92: '알트 소대',
    21: '메이즈 전대', 28: '메이즈 전대',
    25: 'R7 비정규 정찰대', 29: 'R7 비정규 정찰대', 50: 'R7 비정규 정찰대', 86: 'R7 비정규 정찰대'
    
};

const characterAwakeningAssignments = {
    1: 37,
    3: 38,
    16: 92,
    19: 93,
    81: 34
};

// 신규 게임에서 바로 관할하는 인물만 true로 활성화합니다.
// 나머지 인물은 데이터는 보존하되 영입 후보 화면에 ???로 표시됩니다.
const initialCharacterIds = [1, 2, 4];
const managementStartCharacterId = 3;

characterCatalog.forEach(character => {
    character.region = characterRegionAssignments[character.id] || null;
    character.squad = characterSquadAssignments[character.id] || null;
    if (characterAwakeningAssignments[character.id]) {
        character.awakeningFormId = characterAwakeningAssignments[character.id];
    }
});
