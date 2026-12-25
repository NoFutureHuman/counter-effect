// 테라사이드(하) Act 1 공개 시기(2020-04)를 기준으로 관리하는 인물 카탈로그.
// enabled가 false인 인물은 이름과 등급을 숨기고 영입에서도 제외합니다.
const characterCatalog = [
    { id: 1, name: '힐데', rarity: 'SR', enabled: true },
    { id: 2, name: '주시윤', rarity: 'SR', enabled: true },
    { id: 3, name: '유미나', rarity: 'SR', enabled: false },
    { id: 4, name: '이수연', rarity: 'SSR', enabled: true },
    { id: 5, name: '강소영', rarity: 'SSR', enabled: false },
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
    { id: 37, name: '힐데 - 타입 : 지크프리트', rarity: 'UR', enabled: false, awakened: true, awakeningOnly: true, onAcquire: { causality: 2 }, passives: { battleLossProtection: 1, revertsToId: 1 }, passiveDescription: '각성 시 인과율 +2%. 메인스토리를 제외한 전투 패배를 1회 막습니다. 효과가 발동하면 일반 힐데로 돌아가며 재각성할 수 없습니다.' },
    { id: 38, name: '유미나 - 타입 : 펜릴', rarity: 'UR', enabled: false, awakened: true, awakeningOnly: true, combatMultiplier: 1.5, onAcquire: { causality: 1, collapse: -3 }, passiveDescription: '각성 시 인과율 +1%, 붕괴율 -3%. 전투력 1.5배.' },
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
    { id: 52, name: '에스테로사 드 슈발리에', rarity: 'SSR', enabled: false },
    { id: 53, name: '시엘', rarity: 'SSR', enabled: false },
    { id: 54, name: '미리네', rarity: 'SSR', enabled: false },
    { id: 55, name: '관리국 검사', rarity: 'SSR', enabled: false },
    { id: 56, name: '제인 도우', rarity: 'SSR', enabled: false },
    { id: 57, name: '옌 싱 란체스터', rarity: 'SSR', enabled: false },
    { id: 58, name: '이유미', rarity: 'SSR', enabled: false },
    { id: 59, name: '스트롱홀드', rarity: 'SSR', enabled: false },
    { id: 60, name: '진보라', rarity: 'SSR', enabled: false },
    { id: 61, name: '리타 아르세니코', rarity: 'SSR', enabled: false },
    { id: 62, name: '미카★스타', rarity: 'SSR', enabled: false },
    { id: 63, name: '론 리', rarity: 'SSR', enabled: false },
    { id: 64, name: '이디스 트윈즈', rarity: 'SSR', enabled: false },
    { id: 65, name: '시그마', rarity: 'SSR', enabled: true, concealUntilAcquired: true, nonCombat: true, specialAcquisitionOnly: true, specialAcquisition: { region: 'random', chance: 0.05 }, onAcquire: { causality: 1 }, passives: { fundsPerTurn: -10, eterniumPerTurn: -10, informationPerTurn: 50 }, passiveDescription: '전대 편성이 불가능합니다. 획득 시 인과율 +1%. 매턴 자금과 이터니움 -10, 정보 +50.' },
    { id: 66, name: '로이 버넷', rarity: 'SR', enabled: false },
    { id: 67, name: '리브 앨런', rarity: 'SR', enabled: false },
    { id: 68, name: '관리국 총병', rarity: 'SR', enabled: true, concealUntilAcquired: true, unitType: 'soldier' },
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
    { id: 91, name: '캐시', rarity: 'N', enabled: false, concealUntilAcquired: true, episodeRequired: 1, recruitmentAvailable: true },
    { id: 92, name: '심소미', rarity: 'N', enabled: false },
    { id: 93, name: '서윤 - 얼터그레시브', rarity: 'UR', enabled: false, awakened: true, awakeningOnly: true, bossCombatMultiplier: 2, passiveDescription: '메인스토리 보스전에서 전투력이 2배가 됩니다.' },
    { id: 94, name: '나유빈 - 육익', rarity: 'UR', enabled: false, awakened: true, awakeningOnly: true, passives: { badEventChanceBonus: 10, eventResourceMultiplier: 1.3 }, passiveDescription: '배드 이벤트 확률이 10%p 상승합니다. 이벤트에서 얻는 자원이 1.3배가 됩니다.' },
    { id: 95, name: '앨리스 브레이드우드', rarity: 'UR', enabled: true, concealUntilAcquired: true, specialAcquisitionOnly: true, specialAcquisition: { region: 'random', chance: 0.01 }, onAcquire: { causality: 2 }, passives: { fundsPerTurn: 10 }, passiveDescription: '획득 시 인과율 +2%. 매턴 자금 +10.' },
    { id: 96, name: '연화', rarity: 'UR', enabled: true, concealUntilAcquired: true, specialAcquisitionOnly: true, specialAcquisition: { region: 'ground-one', chance: 0.01 }, passives: { seosengPowerMultiplier: 1.2, jooShiyoonPowerMultiplier: 1.2 }, passiveDescription: '같은 전대의 서생과 모든 주시윤 전투력이 1.2배가 됩니다.' },
    { id: 97, name: '이지수', rarity: 'UR', enabled: true, concealUntilAcquired: true, specialAcquisitionOnly: true, specialAcquisition: { region: 'random', chance: 0.01 }, passives: { fundsPerTurn: 15 }, passiveDescription: '매턴 자금 +15.' },
    { id: 98, name: '터미네이터', rarity: 'SSR', enabled: false },
    { id: 99, name: '신디 루퍼', rarity: 'R', enabled: false },
    { id: 100, name: '채리엇', rarity: 'R', enabled: false },
    { id: 101, name: '제압병', rarity: 'R', enabled: false },
    { id: 102, name: '어설트 트루퍼', rarity: 'R', enabled: false },
    { id: 103, name: '유탄소총병', rarity: 'R', enabled: false },
    { id: 104, name: '스팅어 대공포병', rarity: 'R', enabled: false },
    { id: 105, name: '아이언사이드', rarity: 'R', enabled: false },
    { id: 106, name: '박격포 공격대', rarity: 'R', enabled: false },
    { id: 107, name: '소총병', rarity: 'N', enabled: false },
    { id: 108, name: '방패병', rarity: 'N', enabled: false },
    { id: 109, name: '부동저격병', rarity: 'N', enabled: false },
    { id: 110, name: '저격병', rarity: 'N', enabled: false }
];

// 인물 분류와 특성 데이터. 출격 특성 판정 및 인물 상세 정보에서 공통으로 사용합니다.
const characterTraitAssignments = {};
function assignCharacterTraits(personnelType, entries) {
    entries.forEach(([id, ...traits]) => {
        characterTraitAssignments[id] = { personnelType, traits };
    });
}

// 특성 목록: 보유 여부만 판정에 사용합니다.
assignCharacterTraits('counter', [
    [38, 'combat', 'exploration'], [95, 'combat', 'command', 'handiness'],
    [93, 'combat', 'command', 'negotiation', 'intelligence'], [96, 'combat', 'insight', 'exploration'],
    [94, 'combat', 'command', 'insight', 'negotiation'], [37, 'combat', 'command', 'insight'],
    [97, 'combat', 'insight'], [34, 'combat', 'insight', 'negotiation'],
    [29, 'combat', 'insight'], [52, 'combat', 'command'], [14, 'combat', 'insight'],
    [53, 'combat', 'insight'], [54, 'exploration'], [4, 'insight', 'negotiation', 'management'],
    [21, 'combat', 'insight', 'negotiation'], [7, 'insight', 'negotiation'], [19, 'combat', 'insight'],
    [6, 'command', 'negotiation', 'management'], [57, 'command', 'negotiation'],
    [31, 'insight', 'command'], [16, 'command', 'negotiation', 'intelligence'],
    [17, 'command', 'negotiation', 'management'], [58, 'command', 'negotiation'],
    [11, 'combat', 'insight'], [28, 'combat', 'command', 'intelligence'], [15, 'insight', 'command'],
    [60, 'insight', 'negotiation'], [24, 'insight', 'negotiation'],
    [61, 'combat', 'negotiation', 'management'], [62, 'combat', 'negotiation', 'exploration'],
    [63, 'negotiation', 'handiness'], [8, 'combat', 'handiness'], [27, 'combat', 'insight', 'command'],
    [64, 'insight', 'negotiation'], [66, 'insight', 'negotiation'], [67, 'combat', 'exploration'],
    [20, 'combat', 'insight'], [10, 'negotiation', 'management'], [49, 'combat', 'exploration'],
    [1, 'combat', 'insight'], [2, 'combat', 'insight'], [3, 'combat'], [35, 'insight', 'exploration'],
    [22, 'command', 'insight'], [73, 'combat', 'insight'], [74, 'negotiation', 'handiness'],
    [75, 'negotiation'], [46, 'management', 'command'], [77, 'insight', 'negotiation'],
    [9, 'command', 'negotiation'], [78, 'combat'], [79, 'combat'], [80, 'insight'],
    [81, 'insight', 'intelligence'], [82, 'negotiation'], [83, 'combat', 'command'], [84, 'combat'], [32, 'negotiation'],
    [87, 'combat'], [47, 'negotiation', 'intelligence'], [88, 'combat'], [89, 'combat'],
    [45, 'negotiation', 'intelligence'], [23, 'negotiation', 'handiness'],
    [90, 'combat'], [41, 'combat'], [43, 'combat'], [44, 'combat'], [42, 'combat'], [92, 'combat']
]);
assignCharacterTraits('soldier', [
    [98, 'combat', 'command'], [55, 'combat', 'command'], [56, 'negotiation', 'intelligence'],
    [5, 'insight', 'negotiation'], [30, 'negotiation', 'intelligence'], [59, 'combat', 'command'],
    [25, 'command', 'negotiation'], [69, 'combat'], [70, 'combat', 'handiness'], [71, 'combat'],
    [68, 'insight', 'exploration'], [72, 'combat', 'exploration'],
    [50, 'combat'], [100, 'combat'], [101, 'combat'], [102, 'combat'], [103, 'combat'],
    [85, 'command'], [86, 'command'], [104, 'combat'], [105, 'combat'], [106, 'combat'],
    [107, 'combat'], [108, 'combat'], [109, 'combat'], [110, 'combat']
]);
assignCharacterTraits('mechanic', [[65, 'insight', 'negotiation', 'management']]);
assignCharacterTraits('counter', [[18, 'combat', 'handiness'], [51, 'negotiation'], [99, 'combat', 'insight']]);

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
    67: 'charade', 69: 'random', 70: 'random', 71: 'random',
    72: 'random', 73: 'campamento', 74: 'charade', 75: 'ground-one', 76: 'random',
    77: 'charade', 78: 'ground-one', 79: 'ground-one', 80: 'ground-one', 81: 'ground-one',
    82: 'ground-one', 83: 'charade', 84: 'charade', 85: 'ground-one', 86: 'ground-one',
    87: 'charade', 88: 'random', 89: 'ground-one', 90: 'ground-one', 91: 'ground-one', 92: 'random',
    95: 'random', 96: 'ground-one', 97: 'random', 98: 'random', 99: 'campamento',
    100: 'random', 101: 'random', 102: 'random', 103: 'random', 104: 'random',
    105: 'random', 106: 'random', 107: 'random', 108: 'random', 109: 'random', 110: 'random', 68: 'random'
};

// 해당 스쿼드의 네임드 인물을 한 전대에 편성하면 소속 효과가 적용됩니다.
// 메이즈 전대 효과의 보유자는 알렉스와 류드밀라이며, 솔저 유닛은 효과를 받는 대상입니다.
const characterSquadAssignments = {
    1: '펜릴 소대', 2: '펜릴 소대', 3: '펜릴 소대', 37: '펜릴 소대', 38: '펜릴 소대',
    7: '하트 베리', 8: '하트 베리', 9: '하트 베리', 51: '하트 베리',
    11: '알트 소대', 16: '알트 소대', 18: '알트 소대', 49: '알트 소대', 93: '알트 소대',
    21: '메이즈 전대', 28: '메이즈 전대',
    25: 'R7 비정규 정찰대', 29: 'R7 비정규 정찰대', 50: 'R7 비정규 정찰대', 86: 'R7 비정규 정찰대'
    
};

const characterAwakeningAssignments = {
    1: 37,
    3: 38,
    16: 93,
    19: 94,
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

// 2부 인물과 각성 형태
const episodeTwoCharacters = [
  {
    "id": 121,
    "name": "이수연 - 에이스 오브 윙즈",
    "rarity": "UR",
    "enabled": false,
    "concealUntilAcquired": true,
    "episodeRequired": 2,
    "region": "random",
    "awakened": true,
    "awakeningOnly": true,
    "awakeningTechnology": 3,
    "combatMultiplier": 1.3,
    "passiveDescription": "고유효과: 전투력 1.3배, 편성 한 전대가 전투 시에 요구 전투력을 -500한다."
  },
  {
    "id": 122,
    "name": "유나 스프링필드",
    "rarity": "R",
    "enabled": true,
    "concealUntilAcquired": true,
    "episodeRequired": 2,
    "region": "ground-one"
  },
  {
    "id": 123,
    "name": "유나 스프링필드 - 솔라코덱스",
    "rarity": "UR",
    "enabled": false,
    "concealUntilAcquired": true,
    "episodeRequired": 2,
    "region": "random",
    "awakened": true,
    "awakeningOnly": true,
    "awakeningTechnology": 3,
    "combatMultiplier": 1,
    "passiveDescription": "고유효과: 편성 시에 편성 인원에 '레일리'를 추가. 레일리는 유나의 전투력을 물려받는다."
  },
  {
    "id": 124,
    "name": "주시윤 - 아라한",
    "rarity": "UR",
    "enabled": false,
    "concealUntilAcquired": true,
    "episodeRequired": 2,
    "region": "random",
    "awakened": true,
    "awakeningOnly": true,
    "awakeningTechnology": 3,
    "combatMultiplier": 1.3,
    "passiveDescription": "고유효과: 획득 시 인과율 +1%, 전투력 1.3배, 전투력 체크 실패시에 1회에 한해 재판정이 가능하다(전투당 1회).",
    "onAcquire": {
      "causality": 1
    }
  },
  {
    "id": 125,
    "name": "호라이즌",
    "rarity": "SSR",
    "enabled": true,
    "concealUntilAcquired": true,
    "episodeRequired": 2,
    "region": "random"
  },
  {
    "id": 126,
    "name": "호라이즌 - 콜드 케이스",
    "rarity": "UR",
    "enabled": false,
    "concealUntilAcquired": true,
    "episodeRequired": 2,
    "region": "random",
    "awakened": true,
    "awakeningOnly": true,
    "awakeningTechnology": 3,
    "combatMultiplier": 1.5,
    "passiveDescription": "고유효과: 획득 시 인과율 +1%, 전투력 1.5배, 편성한 전대가 전투력 체크 시 전투력과 관계없이 성공판정이 가능하다.(회차당 1회)",
    "onAcquire": {
      "causality": 1
    }
  },
  {
    "id": 127,
    "name": "제이크 워커 - 스톰 브링거",
    "rarity": "UR",
    "enabled": false,
    "concealUntilAcquired": true,
    "episodeRequired": 2,
    "region": "random",
    "awakened": true,
    "awakeningOnly": true,
    "awakeningTechnology": 3,
    "combatMultiplier": 2.5,
    "passiveDescription": "고유효과: 전투력 2.5배."
  },
  {
    "id": 128,
    "name": "신지아 - 싱귤러리티",
    "rarity": "UR",
    "enabled": false,
    "concealUntilAcquired": true,
    "episodeRequired": 2,
    "region": "random",
    "awakened": true,
    "awakeningOnly": true,
    "awakeningTechnology": 3,
    "combatMultiplier": 1,
    "passiveDescription": "고유효과: 자금을 매 턴 +15, 이터니움을 매 턴 +15 얻는다."
  },
  {
    "id": 129,
    "name": "마리아 안토노프 - 가르강튀아",
    "rarity": "UR",
    "enabled": false,
    "concealUntilAcquired": true,
    "episodeRequired": 2,
    "region": "random",
    "awakened": true,
    "awakeningOnly": true,
    "awakeningTechnology": 3,
    "combatMultiplier": 1,
    "passiveDescription": "고유효과: 이터니움을 매턴 +20 얻는다. 편성한 전대의 리더일 경우, 대성공 확률이 10%증가하며 출격한 출격의 특성보상이 1.5배 증가한다."
  },
  {
    "id": 130,
    "name": "큐리안",
    "rarity": "UR",
    "enabled": true,
    "concealUntilAcquired": true,
    "episodeRequired": 2,
    "region": "random",
    "directRecruitment": true,
    "passiveDescription": "고유효과: 획득 시 인과율 +1%, 전투력 1.3배, 함께 편성한 솔저들의 전투력 1.25배. 워든은 +100을 추가로 받는다.",
    "onAcquire": {
      "causality": 1
    },
    "combatMultiplier": 1.3
  },
  {
    "id": 131,
    "name": "시그마 - 파이널 페이즈",
    "rarity": "UR",
    "enabled": false,
    "concealUntilAcquired": true,
    "episodeRequired": 2,
    "region": "random",
    "awakened": true,
    "awakeningOnly": true,
    "awakeningTechnology": 3,
    "combatMultiplier": 1.3,
    "passiveDescription": "고유효과: 시그마-파이널 페이즈가 편성 가능한 상태가 된다(본래 시그마(SSR)의 패시브 효과는 그대로 적용된다). 획득 시 인과율 +2%, 전투력 1.3, 함께 편성한 메카닉들의 전투력을 +50한다.",
    "onAcquire": {
      "causality": 2
    }
  },
  {
    "id": 132,
    "name": "레지나 맥크레디",
    "rarity": "SSR",
    "enabled": true,
    "concealUntilAcquired": true,
    "episodeRequired": 2,
    "region": "random"
  },
  {
    "id": 133,
    "name": "레지나 맥크레디 - 종신 학회장",
    "rarity": "UR",
    "enabled": false,
    "concealUntilAcquired": true,
    "episodeRequired": 2,
    "region": "random",
    "awakened": true,
    "awakeningOnly": true,
    "awakeningTechnology": 3,
    "combatMultiplier": 1,
    "passiveDescription": "고유효과: 획득 시 붕괴율을 -3%한다. 오버플로우 턴을 5턴 늦춘다. 모든 이벤트로 인한 붕괴율 증가량을 50% 감소시킨다.(소수점 올림)",
    "onAcquire": {
      "collapse": -3
    }
  },
  {
    "id": 135,
    "name": "나나하라 치후유 - 역신베기",
    "rarity": "UR",
    "enabled": false,
    "concealUntilAcquired": true,
    "episodeRequired": 2,
    "region": "random",
    "awakened": true,
    "awakeningOnly": true,
    "awakeningTechnology": 4,
    "combatMultiplier": 2,
    "passiveDescription": "고유효과: 전투력 2배, 20%확률로 전투력에 관계없이 성공 판정을 하며, 출격일 경우 성공 판정이후 30%확률로 대성공이 된다."
  },
  {
    "id": 136,
    "name": "류드밀라 - 크레스니크",
    "rarity": "UR",
    "enabled": false,
    "concealUntilAcquired": true,
    "episodeRequired": 2,
    "region": "random",
    "awakened": true,
    "awakeningOnly": true,
    "awakeningTechnology": 3,
    "combatMultiplier": 1.3,
    "passiveDescription": "고유효과: 획득 시 인과율 +3%, 전투력 1.3배, 편성한 전대의 리더를 맡을 경우, 편성한 전대의 편성 가능 숫자가 7명으로 확장된다.",
    "onAcquire": {
      "causality": 3
    }
  },
  {
    "id": 137,
    "name": "카린 웡 - 미네르바",
    "rarity": "UR",
    "enabled": false,
    "concealUntilAcquired": true,
    "episodeRequired": 2,
    "region": "random",
    "awakened": true,
    "awakeningOnly": true,
    "awakeningTechnology": 3,
    "combatMultiplier": 1,
    "passiveDescription": "고유효과: 편성한 전대의 리더를 맡을 경우, 편성한 전대원들의 전투력을 1.25배 한다. 출격 시 대성공이 발생한다면 소비한 자원을 돌려받는다."
  },
  {
    "id": 138,
    "name": "나나하라 치후유",
    "rarity": "SSR",
    "enabled": true,
    "concealUntilAcquired": true,
    "episodeRequired": 2,
    "region": "ground-one"
  },
  {
    "id": 139,
    "name": "나나하라 치나츠",
    "rarity": "SSR",
    "enabled": true,
    "concealUntilAcquired": true,
    "episodeRequired": 2,
    "region": "ground-one"
  },
  {
    "id": 140,
    "name": "하야미 사나에",
    "rarity": "SSR",
    "enabled": true,
    "concealUntilAcquired": true,
    "episodeRequired": 2,
    "region": "ground-one"
  },
  {
    "id": 141,
    "name": "베로니카",
    "rarity": "SSR",
    "enabled": true,
    "concealUntilAcquired": true,
    "episodeRequired": 2,
    "region": "ground-one"
  },
  {
    "id": 142,
    "name": "릴리",
    "rarity": "SSR",
    "enabled": true,
    "concealUntilAcquired": true,
    "episodeRequired": 2,
    "region": "ground-one"
  },
  {
    "id": 143,
    "name": "이유리",
    "rarity": "SSR",
    "enabled": true,
    "concealUntilAcquired": true,
    "episodeRequired": 2,
    "region": "ground-one"
  },
  {
    "id": 144,
    "name": "최지훈",
    "rarity": "SSR",
    "enabled": true,
    "concealUntilAcquired": true,
    "episodeRequired": 2,
    "region": "ground-one"
  },
  {
    "id": 145,
    "name": "아인&츠바이",
    "rarity": "SSR",
    "enabled": true,
    "concealUntilAcquired": true,
    "episodeRequired": 2,
    "region": "charade"
  },
  {
    "id": 146,
    "name": "나이엘 블루스틸",
    "rarity": "SSR",
    "enabled": true,
    "concealUntilAcquired": true,
    "episodeRequired": 2,
    "region": "ground-one"
  },
  {
    "id": 147,
    "name": "스카이 레이필드",
    "rarity": "SSR",
    "enabled": true,
    "concealUntilAcquired": true,
    "episodeRequired": 2,
    "region": "ground-one"
  },
  {
    "id": 148,
    "name": "케이시 빈즈",
    "rarity": "SSR",
    "enabled": true,
    "concealUntilAcquired": true,
    "episodeRequired": 2,
    "region": "ground-one"
  },
  {
    "id": 149,
    "name": "라라 예거",
    "rarity": "SSR",
    "enabled": true,
    "concealUntilAcquired": true,
    "episodeRequired": 2,
    "region": "random"
  },
  {
    "id": 150,
    "name": "루시드",
    "rarity": "SSR",
    "enabled": true,
    "concealUntilAcquired": true,
    "episodeRequired": 2,
    "region": "charade"
  },
  {
    "id": 151,
    "name": "드라코",
    "rarity": "SSR",
    "enabled": true,
    "concealUntilAcquired": true,
    "episodeRequired": 2,
    "region": "front-bay"
  },
  {
    "id": 152,
    "name": "하야미 카나데",
    "rarity": "SSR",
    "enabled": true,
    "concealUntilAcquired": true,
    "episodeRequired": 2,
    "region": "ground-one"
  },
  {
    "id": 153,
    "name": "그레모리",
    "rarity": "SSR",
    "enabled": true,
    "concealUntilAcquired": true,
    "episodeRequired": 2,
    "region": "ground-one"
  },
  {
    "id": 154,
    "name": "니콜",
    "rarity": "SSR",
    "enabled": true,
    "concealUntilAcquired": true,
    "episodeRequired": 2,
    "region": "ground-one"
  },
  {
    "id": 155,
    "name": "라파엘라",
    "rarity": "SSR",
    "enabled": true,
    "concealUntilAcquired": true,
    "episodeRequired": 2,
    "region": "ground-one"
  },
  {
    "id": 156,
    "name": "도로시",
    "rarity": "SSR",
    "enabled": true,
    "concealUntilAcquired": true,
    "episodeRequired": 2,
    "region": "random"
  },
  {
    "id": 157,
    "name": "리온",
    "rarity": "SSR",
    "enabled": true,
    "concealUntilAcquired": true,
    "episodeRequired": 2,
    "region": "random"
  },
  {
    "id": 158,
    "name": "모르스",
    "rarity": "SSR",
    "enabled": true,
    "concealUntilAcquired": true,
    "episodeRequired": 2,
    "region": "random"
  },
  {
    "id": 159,
    "name": "레버넌트",
    "rarity": "SSR",
    "enabled": true,
    "concealUntilAcquired": true,
    "episodeRequired": 2,
    "region": "charade"
  },
  {
    "id": 160,
    "name": "루루 나이트메어",
    "rarity": "SSR",
    "enabled": true,
    "concealUntilAcquired": true,
    "episodeRequired": 2,
    "region": "random"
  },
  {
    "id": 161,
    "name": "비블리데 루체",
    "rarity": "SSR",
    "enabled": true,
    "concealUntilAcquired": true,
    "episodeRequired": 2,
    "region": "campamento"
  },
  {
    "id": 162,
    "name": "워든",
    "rarity": "SSR",
    "enabled": true,
    "concealUntilAcquired": true,
    "episodeRequired": 2,
    "region": "random"
  },
  {
    "id": 163,
    "name": "엘라",
    "rarity": "SSR",
    "enabled": true,
    "concealUntilAcquired": true,
    "episodeRequired": 2,
    "region": "random"
  },
  {
    "id": 164,
    "name": "레비아 타니스",
    "rarity": "SSR",
    "enabled": true,
    "concealUntilAcquired": true,
    "episodeRequired": 2,
    "region": "random"
  },
  {
    "id": 165,
    "name": "허수아",
    "rarity": "SSR",
    "enabled": true,
    "concealUntilAcquired": true,
    "episodeRequired": 2,
    "region": "random"
  },
  {
    "id": 166,
    "name": "크리스",
    "rarity": "SSR",
    "enabled": true,
    "concealUntilAcquired": true,
    "episodeRequired": 2,
    "region": "charade"
  },
  {
    "id": 167,
    "name": "아그네스",
    "rarity": "SSR",
    "enabled": true,
    "concealUntilAcquired": true,
    "episodeRequired": 2,
    "region": "campamento"
  },
  {
    "id": 168,
    "name": "레베카",
    "rarity": "SSR",
    "enabled": true,
    "concealUntilAcquired": true,
    "episodeRequired": 2,
    "region": "random",
    "personnelType": "counter",
    "traits": [
      "combat",
      "exploration"
    ]
  },
  {
    "id": 169,
    "name": "라우라 베아트릭스",
    "rarity": "SR",
    "enabled": true,
    "concealUntilAcquired": true,
    "episodeRequired": 2,
    "region": "ground-one"
  },
  {
    "id": 170,
    "name": "에블린 켈러",
    "rarity": "SR",
    "enabled": true,
    "concealUntilAcquired": true,
    "episodeRequired": 2,
    "region": "ground-one"
  },
  {
    "id": 171,
    "name": "나유카 미나토",
    "rarity": "SR",
    "enabled": true,
    "concealUntilAcquired": true,
    "episodeRequired": 2,
    "region": "ground-one"
  },
  {
    "id": 172,
    "name": "오오가미 마사키",
    "rarity": "SR",
    "enabled": true,
    "concealUntilAcquired": true,
    "episodeRequired": 2,
    "region": "ground-one"
  },
  {
    "id": 173,
    "name": "리벳",
    "rarity": "SR",
    "enabled": true,
    "concealUntilAcquired": true,
    "episodeRequired": 2,
    "region": "charade"
  },
  {
    "id": 174,
    "name": "강민우",
    "rarity": "SR",
    "enabled": true,
    "concealUntilAcquired": true,
    "episodeRequired": 2,
    "region": "ground-one"
  },
  {
    "id": 175,
    "name": "브라우니 무어",
    "rarity": "SR",
    "enabled": true,
    "concealUntilAcquired": true,
    "episodeRequired": 2,
    "region": "ground-one"
  },
  {
    "id": 176,
    "name": "아르티 라나",
    "rarity": "SR",
    "enabled": true,
    "concealUntilAcquired": true,
    "episodeRequired": 2,
    "region": "ground-one"
  },
  {
    "id": 177,
    "name": "잉그리드 요하나",
    "rarity": "R",
    "enabled": true,
    "concealUntilAcquired": true,
    "episodeRequired": 2,
    "region": "ground-one"
  },
  {
    "id": 178,
    "name": "리코리스",
    "rarity": "R",
    "enabled": true,
    "concealUntilAcquired": true,
    "episodeRequired": 2,
    "region": "ground-one"
  }
];
characterCatalog.push(...episodeTwoCharacters);
const episodeTwoAwakeningLinks = [[4, 121], [122, 123], [2, 124], [125, 126], [20, 127], [6, 128], [27, 129], [65, 131], [132, 133], [138, 135], [28, 136], [15, 137]];
episodeTwoAwakeningLinks.forEach(([baseId, formId]) => {
    const base = characterCatalog.find(character => character.id === baseId);
    if (base) base.awakeningFormId = formId;
});

// 2부 특성 및 각성 기술 조건
const episodeTwoProfiles = {"레베카": ["counter", ["combat", "exploration"]], "이수연 - 에이스 오브 윙즈": ["counter", ["combat", "insight", "negotiation", "management"]], "유나 스프링필드 - 솔라코덱스": ["counter", ["combat", "insight", "handiness"]], "주시윤 - 아라한": ["counter", ["combat", "insight", "negotiation"]], "호라이즌 - 콜드 케이스": ["mechanic", ["combat", "negotiation", "handiness", "exploration"]], "제이크 워커 - 스톰 브링거": ["counter", ["combat", "insight", "command"]], "신지아 - 싱귤러리티": ["counter", ["command", "negotiation", "management", "handiness"]], "마리아 안토노프 - 가르강튀아": ["counter", ["combat", "insight", "command"]], "큐리안": ["soldier", ["combat", "insight", "command"]], "시그마 - 파이널 페이즈": ["mechanic", ["combat", "insight", "negotiation", "management"]], "레지나 맥크레디 - 종신 학회장": ["counter", ["insight", "command", "management", "intelligence"]], "나나하라 치후유 - 역신베기": ["counter", ["combat", "command", "handiness", "exploration"]], "류드밀라 - 크레스니크": ["counter", ["combat", "insight", "command", "intelligence"]], "카린 웡 - 미네르바": ["counter", ["combat", "insight", "command", "negotiation"]], "나나하라 치후유": ["counter", ["combat", "handiness", "exploration"]], "나나하라 치나츠": ["counter", ["insight", "command", "negotiation"]], "하야미 사나에": ["counter", ["insight", "handiness"]], "레지나 맥크레디": ["counter", ["insight", "intelligence"]], "베로니카": ["soldier", ["combat", "handiness", "intelligence"]], "릴리": ["counter", ["handiness", "intelligence"]], "이유리": ["counter", ["combat", "negotiation", "exploration"]], "최지훈": ["soldier", ["combat", "command"]], "아인&츠바이": ["counter", ["combat", "intelligence"]], "나이엘 블루스틸": ["counter", ["combat", "negotiation"]], "스카이 레이필드": ["counter", ["negotiation", "intelligence"]], "케이시 빈즈": ["counter", ["handiness", "management", "exploration"]], "라라 예거": ["counter", ["handiness", "intelligence", "exploration"]], "루시드": ["counter", ["command", "handiness"]], "호라이즌": ["mechanic", ["combat", "negotiation", "handiness"]], "드라코": ["counter", ["combat", "command"]], "하야미 카나데": ["counter", ["combat", "intelligence"]], "그레모리": ["counter", ["insight", "intelligence"]], "니콜": ["counter", ["insight", "management", "intelligence"]], "라파엘라": ["counter", ["combat", "insight"]], "도로시": ["soldier", ["negotiation", "exploration"]], "리온": ["counter", ["negotiation", "handiness"]], "모르스": ["mechanic", ["combat", "insight", "exploration"]], "레버넌트": ["soldier", ["negotiation", "intelligence", "exploration"]], "루루 나이트메어": ["counter", ["insight", "exploration"]], "비블리데 루체": ["counter", ["negotiation", "exploration"]], "워든": ["soldier", ["combat", "insight"]], "엘라": ["counter", ["command", "negotiation"]], "레비아 타니스": ["counter", ["combat", "exploration"]], "허수아": ["mechanic", ["insight", "exploration"]], "크리스": ["counter", ["negotiation", "intelligence"]], "아그네스": ["counter", ["combat", "handiness"]], "라우라 베아트릭스": ["counter", ["insight", "handiness", "management"]], "에블린 켈러": ["counter", ["handiness", "management"]], "나유카 미나토": ["counter", ["insight", "negotiation"]], "오오가미 마사키": ["counter", ["combat", "negotiation"]], "리벨": ["soldier", ["combat", "insight"]], "강민우": ["soldier", ["combat", "insight"]], "브라우니 무어": ["soldier", ["command", "exploration"]], "아르티 라나": ["counter", ["insight", "handiness"]], "유나 스프링필드": ["counter", ["insight", "handiness"]], "잉그리드 요하나": ["counter", ["combat"]], "리코리스": ["counter", ["combat", "intelligence"]], "리벳": ["soldier", ["combat", "insight"]]};
const episodeTwoTech = {"이수연 - 에이스 오브 윙즈": 3, "유나 스프링필드 - 솔라코덱스": 4, "주시윤 - 아라한": 3, "호라이즌 - 콜드 케이스": 4, "제이크 워커 - 스톰 브링거": 3, "신지아 -": 3, "마리아 안토노프 - 가르강튀아": 3, "시그마 - 파이널 페이즈": 3, "레지나 맥크레디 - 종신 학회장": 4, "나나하라 치후유 - 역신베기": 4, "류드밀라 - 크레스니크": 4, "카린 웡 - 미네르바": 3};
episodeTwoCharacters.forEach(character => {
    const normalizedName = character.name.replace(/\s+/g, ' ').trim();
    character.name = normalizedName;
    const techName = normalizedName === '나나하라 치후유 - 역신베기' ? '나나하라 치우휴 - 역신베기' : normalizedName;
    if (episodeTwoTech[techName]) character.awakeningTechnology = episodeTwoTech[techName];
    const profile = episodeTwoProfiles[character.name] || episodeTwoProfiles[character.name.replace("치후유 -", "치우휴 -")] || (character.name === "리벳" ? episodeTwoProfiles["리벳"] : null);
    if (profile) { character.personnelType = profile[0]; if (profile[0] !== "counter") character.unitType = profile[0]; character.traits = profile[1]; }
    if (episodeTwoTech[character.name]) character.awakeningTechnology = episodeTwoTech[character.name];
});

const episodeTwoRegions = {"레베카": "random", "나나하라 치후유": "ground-one", "나나하라 치나츠": "ground-one", "하야미 사나에": "ground-one", "레지나 맥크레디": "charade", "베로니카": "ground-one", "릴리": "ground-one", "이유리": "ground-one", "최지훈": "ground-one", "아인&츠바이": "charade", "나이엘 블루스틸": "ground-one", "스카이 레이필드": "ground-one", "케이시 빈즈": "ground-one", "라라 예거": "random", "루시드": "charade", "호라이즌": "charade", "드라코": "front-bay", "하야미 카나데": "ground-one", "그레모리": "ground-one", "니콜": "ground-one", "라파엘라": "ground-one", "도로시": "random", "리온": "random", "모르스": "random", "레버넌트": "charade", "루루 나이트메어": "random", "비블리데 루체": "campamento", "워든": "random", "엘라": "random", "레비아 타니스": "random", "허수아": "random", "크리스": "charade", "아그네스": "campamento", "라우라 베아트릭스": "ground-one", "에블린 켈러": "ground-one", "나유카 미나토": "ground-one", "오오가미 마사키": "ground-one", "리벳": "charade", "강민우": "ground-one", "브라우니 무어": "ground-one", "아르티 라나": "ground-one", "유나 스프링필드": "ground-one", "잉그리드 요하나": "ground-one", "리코리스": "ground-one"};
episodeTwoCharacters.forEach(character => {
    if (!character.awakeningOnly && episodeTwoRegions[character.name]) character.region = episodeTwoRegions[character.name];
    if (character.unitType === "counter") delete character.unitType;
});

// 매턴 자원 효과
episodeTwoCharacters.find(character => character.id === 128).passives = { fundsPerTurn: 15, eterniumPerTurn: 15 };
episodeTwoCharacters.find(character => character.id === 129).passives = { eterniumPerTurn: 20 };
episodeTwoCharacters.find(character => character.id === 131).passives = {
    fundsPerTurn: -10, eterniumPerTurn: -10, informationPerTurn: 50
};

// 같은 전대의 인물에게 적용되는 고유 전투력 효과
episodeTwoCharacters.find(character => character.id === 130).squadPowerEffect = {
    soldierMultiplier: 1.25, namedBonuses: { 162: 100 }
};
episodeTwoCharacters.find(character => character.id === 131).squadPowerEffect = {
    mechanicBonus: 50
};
episodeTwoCharacters.find(character => character.id === 137).squadPowerEffect = {
    leaderMultiplier: 1.25
};

// 3부에서 해금할 인물입니다. 현재 인식 ID를 부여하지 않습니다.
const deferredCharacters = [
  {
    "name": "크리스티나 브레히트",
    "rarity": "SSR",
    "enabled": false,
    "concealUntilAcquired": true,
    "episodeRequired": 3,
    "region": "random",
    "key": "christina-brecht",
    "personnelType": "counter",
    "traits": [
      "combat",
      "negotiation",
      "intelligence"
    ]
  },
  {
    "name": "크리스티나 브레히트 - 그리핀 라이더",
    "rarity": "UR",
    "enabled": false,
    "concealUntilAcquired": true,
    "episodeRequired": 3,
    "region": "random",
    "awakened": true,
    "awakeningOnly": true,
    "awakeningTechnology": 4,
    "combatMultiplier": 1.3,
    "passiveDescription": "고유효과: 획득 시 인과율 +1%, 전투력 1.3배, 편성한 전대의 리더를 맡을 경우, N과 R등급의 유닛들의 전투력을 +100한다. 크리스를 제외한 부대인원이 전원 N, R 등급일 경우, 전대 최종 전투력을 1.5배한다.",
    "onAcquire": {
      "causality": 1
    },
    "key": "christina-griffin-rider",
    "personnelType": "counter",
    "traits": [
      "combat",
      "negotiation",
      "intelligence"
    ],
    "squadPowerEffect": {
      "leaderLowRarityBonus": 100,
      "leaderLowRarityTeamMultiplier": 1.5
    }
  }
];

// 1부 명단과 특성 자료에 따른 분류입니다.
characterCatalog.push({ id: 179, name: '한소림', rarity: 'SR', enabled: false, concealUntilAcquired: true, episodeRequired: 1 });
const episodeOneProfiles = {"1":["counter",["combat","insight"]],"2":["counter",["combat","insight"]],"3":["counter",["combat"]],"4":["counter",["insight","negotiation","management"]],"5":["soldier",["insight","negotiation"]],"6":["counter",["command","negotiation","management"]],"7":["counter",["insight","negotiation"]],"8":["counter",["combat","handiness"]],"9":["counter",["command","negotiation"]],"10":["counter",["negotiation","management"]],"11":["counter",["combat","insight"]],"12":["counter",["insight","command"]],"14":["counter",["combat","insight"]],"15":["counter",["insight","command"]],"16":["counter",["command","negotiation","intelligence"]],"17":["counter",["command","negotiation","management"]],"18":["counter",["combat","handiness"]],"19":["counter",["combat","insight"]],"20":["counter",["combat","insight"]],"21":["counter",["combat","insight","negotiation"]],"22":["counter",["command","insight"]],"23":["counter",["negotiation","handiness"]],"24":["counter",["insight","negotiation"]],"25":["soldier",["command","negotiation"]],"27":["counter",["combat","insight","command"]],"28":["counter",["combat","command","intelligence"]],"29":["counter",["combat","insight"]],"30":["soldier",["negotiation","intelligence"]],"31":["counter",["insight","command"]],"32":["counter",["negotiation"]],"34":["counter",["combat","insight","negotiation"]],"35":["counter",["insight","exploration"]],"37":["counter",["combat","command","insight"]],"38":["counter",["combat","exploration"]],"41":["counter",["combat"]],"42":["counter",["combat"]],"43":["counter",["combat"]],"44":["counter",["combat"]],"45":["counter",["negotiation","intelligence"]],"46":["counter",["management","command"]],"47":["counter",["negotiation","intelligence"]],"49":["counter",["combat","exploration"]],"50":["soldier",["combat"]],"51":["counter",["negotiation"]],"52":["counter",["combat","command"]],"53":["counter",["combat","insight"]],"54":["counter",["combat","exploration"]],"55":["soldier",["combat","command"]],"56":["soldier",["negotiation","intelligence"]],"57":["counter",["command","negotiation"]],"58":["counter",["command","negotiation"]],"59":["soldier",["combat","command"]],"60":["counter",["insight","negotiation"]],"61":["counter",["combat","negotiation","management"]],"62":["counter",["combat","negotiation","exploration"]],"63":["counter",["negotiation","handiness"]],"64":["counter",["insight","negotiation"]],"65":["mechanic",["insight","negotiation","management"]],"66":["counter",["insight","negotiation"]],"67":["counter",["combat","exploration"]],"69":["soldier",["combat"]],"70":["soldier",["combat","handiness"]],"71":["soldier",["combat"]],"73":["counter",["combat","insight"]],"74":["counter",["negotiation","handiness"]],"75":["counter",["negotiation"]],"76":["soldier",["combat","exploration"]],"77":["counter",["insight","negotiation"]],"79":["counter",["combat"]],"80":["counter",["insight"]],"81":["counter",["insight","intelligence"]],"82":["counter",["negotiation"]],"83":["counter",["combat","command"]],"84":["counter",["combat"]],"85":["soldier",["command"]],"86":["soldier",["command"]],"87":["counter",["combat"]],"88":["counter",["combat"]],"89":["counter",["combat"]],"90":["counter",["combat"]],"91":["counter",["negotiation"]],"93":["counter",["combat","command","negotiation","intelligence"]],"94":["counter",["combat","command","insight","negotiation"]],"95":["counter",["combat","command","handiness"]],"96":["counter",["combat","insight","exploration"]],"97":["counter",["combat","insight"]],"98":["soldier",["combat","command"]],"99":["counter",["combat","insight"]],"100":["soldier",["combat"]],"101":["soldier",["combat"]],"102":["soldier",["combat"]],"103":["soldier",["combat"]],"104":["soldier",["combat"]],"105":["soldier",["combat"]],"106":["soldier",["combat"]],"107":["soldier",["combat"]],"108":["soldier",["combat"]],"109":["soldier",["combat"]],"110":["soldier",["combat"]],"179":["soldier",["negotiation","command"]],"92":["counter",["combat"]]};
const episodeOneLocations = {"1":"ground-one","2":"ground-one","3":"ground-one","4":"ground-one","5":"ground-one","6":"ground-one","7":"charade","8":"ground-one","9":"ground-one","10":"ground-one","11":"ground-one","12":"chamber","14":"random","15":"random","16":"ground-one","17":"charade","18":"ground-one","19":"random","20":"chamber","21":"random","22":"charade","23":"campamento","24":"ground-one","25":"ground-one","27":"chamber","28":"random","29":"ground-one","30":"chamber","31":"random","32":"ground-one","35":"front-bay","41":"charade","42":"charade","43":"random","44":"charade","45":"random","46":"ground-one","47":"random","49":"ground-one","50":"ground-one","51":"ground-one","52":"charade","53":"ground-one","54":"campamento","55":"random","56":"chamber","57":"ground-one","58":"ground-one","59":"random","60":"ground-one","61":"charade","62":"ground-one","63":"random","64":"ground-one","65":"random","66":"charade","67":"charade","69":"random","70":"random","71":"random","73":"campamento","74":"charade","75":"ground-one","76":"random","77":"charade","78":"ground-one","79":"ground-one","80":"ground-one","81":"ground-one","82":"ground-one","83":"charade","84":"charade","85":"ground-one","86":"ground-one","87":"charade","88":"random","89":"ground-one","90":"ground-one","91":"ground-one","95":"random","96":"ground-one","97":"random","98":"random","99":"campamento","100":"random","101":"random","102":"random","103":"random","104":"random","105":"random","106":"random","107":"random","108":"random","109":"random","110":"random","179":"ground-one","92":"random"};
Object.entries(episodeOneProfiles).forEach(([id, [personnelType, traits]]) => {
    const entry = characterCatalog.find(character => character.id === Number(id));
    if (!entry) return;
    entry.personnelType = personnelType;
    entry.traits = traits;
    if (personnelType === 'counter') delete entry.unitType;
    else entry.unitType = personnelType;
});
Object.entries(episodeOneLocations).forEach(([id, region]) => {
    const entry = characterCatalog.find(character => character.id === Number(id));
    if (entry && !entry.awakeningOnly) entry.region = region;
});
characterCatalog.find(character => character.id === 46).rarity = 'SR';

// 2부 추가 인물. 1부에서는 탐색과 영입 대상에 포함되지 않습니다.
characterCatalog.push({
    id: 180, name: '나오', rarity: 'SSR', enabled: true,
    concealUntilAcquired: true, episodeRequired: 2, region: 'random',
    personnelType: 'counter', traits: ['handiness', 'exploration']
});

// 제공된 특성표의 보유 여부를 적용합니다.
const updatedCharacterTraits = {
    4: ['insight', 'negotiation', 'management'],
    14: ['combat', 'insight'], 15: ['insight', 'command'],
    17: ['command', 'negotiation', 'management'], 21: ['combat', 'insight', 'negotiation'],
    25: ['command', 'negotiation'], 28: ['combat', 'command', 'intelligence'],
    31: ['insight', 'command'], 52: ['combat', 'command'],
    55: ['combat', 'command'], 62: ['negotiation', 'handiness'], 67: ['combat', 'exploration'],
    68: ['insight', 'exploration'], 72: ['combat', 'exploration'],
    73: ['combat', 'insight'], 74: ['negotiation', 'handiness'],
    78: ['combat'], 81: ['insight', 'intelligence'], 86: ['command'],
    88: ['combat'], 89: ['combat'], 92: ['combat'],
    121: ['combat', 'insight', 'negotiation', 'management'],
    128: ['command', 'negotiation', 'management', 'handiness'],
    132: ['insight', 'intelligence'], 141: ['combat', 'handiness', 'intelligence'],
    142: ['handiness', 'intelligence'], 144: ['combat', 'command'],
    145: ['combat', 'intelligence'], 150: ['command', 'handiness'],
    153: ['insight', 'intelligence'], 156: ['negotiation', 'exploration'],
    159: ['negotiation', 'intelligence', 'exploration'], 163: ['command', 'negotiation'],
    165: ['insight', 'exploration'], 166: ['negotiation', 'intelligence'],
    167: ['combat', 'handiness'], 175: ['command', 'exploration'],
    177: ['combat'], 178: ['combat', 'intelligence']
};
Object.entries(updatedCharacterTraits).forEach(([id, traits]) => {
    const character = characterCatalog.find(entry => entry.id === Number(id));
    if (character) character.traits = traits;
});
const heiSooAh = characterCatalog.find(character => character.id === 165);
heiSooAh.unitTypes = ['soldier', 'mechanic'];
const curian = characterCatalog.find(character => character.id === 130);
curian.specialAcquisitionOnly = true;
curian.specialAcquisition = { region: 'random', chance: 0.01 };
delete curian.directRecruitment;
characterCatalog.find(character => character.id === 126).traits = ['combat', 'negotiation', 'handiness', 'exploration'];
characterCatalog.find(character => character.id === 135).traits = ['combat', 'command', 'handiness', 'exploration'];
// 인물 명단에는 없지만 2부 특성표에 기재된 인물입니다. 소속 지역이 없어 무작위로 분류합니다.
characterCatalog.push({
    id: 181, name: '리벨', rarity: 'SR', enabled: true,
    concealUntilAcquired: true, episodeRequired: 2, region: 'random',
    personnelType: 'soldier', unitType: 'soldier', traits: ['combat', 'insight']
});
