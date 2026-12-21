import type { BaseForm, BaseRelation } from "./baseForm";

/**
 * Irregular English forms (CLAUDE.md "Vocab" > "Bentuk turunan kata"): the dictionary often
 * answers "went" with the definitions of "go" without saying so, so these are known here. Only
 * irregular forms; no suffix rules (-ing, -ed, -s, -er).
 *
 * Verbs: "base past participle", alternatives with "|". A form equal to its base is left out.
 */
const VERBS = `
abide abode abode
arise arose arisen
awake awoke awoken
be was|were been
bear bore borne|born
beat beat beaten
become became become
befall befell befallen
beget begot begotten
begin began begun
behold beheld beheld
bend bent bent
beseech besought besought
bind bound bound
bite bit bitten
bleed bled bled
blow blew blown
break broke broken
breed bred bred
bring brought brought
build built built
burn burnt burnt
buy bought bought
catch caught caught
choose chose chosen
cleave clove cloven
cling clung clung
come came come
creep crept crept
deal dealt dealt
dig dug dug
do did done
draw drew drawn
dream dreamt dreamt
drink drank drunk
drive drove driven
dwell dwelt dwelt
eat ate eaten
fall fell fallen
feed fed fed
feel felt felt
fight fought fought
find found found
flee fled fled
fling flung flung
fly flew flown
forbid forbade forbidden
foresee foresaw foreseen
forget forgot forgotten
forgive forgave forgiven
forsake forsook forsaken
freeze froze frozen
get got gotten
give gave given
go went gone
grind ground ground
grow grew grown
hang hung hung
have had had
hear heard heard
hew hewed hewn
hide hid hidden
hold held held
keep kept kept
kneel knelt knelt
know knew known
lay laid laid
lead led led
lean leant leant
leap leapt leapt
learn learnt learnt
leave left left
lend lent lent
lie lay lain
light lit lit
lose lost lost
make made made
mean meant meant
meet met met
mislead misled misled
mistake mistook mistaken
misunderstand misunderstood misunderstood
mow mowed mown
outdo outdid outdone
outgrow outgrew outgrown
outrun outran outrun
overcome overcame overcome
overhear overheard overheard
oversee oversaw overseen
oversleep overslept overslept
overtake overtook overtaken
overthrow overthrew overthrown
partake partook partaken
pay paid paid
prove proved proven
rebuild rebuilt rebuilt
redo redid redone
repay repaid repaid
retell retold retold
rewrite rewrote rewritten
ride rode ridden
ring rang rung
rise rose risen
run ran run
saw sawed sawn
say said said
see saw seen
seek sought sought
sell sold sold
send sent sent
sew sewed sewn
shake shook shaken
shear sheared shorn
shine shone shone
shoe shod shod
shoot shot shot
show showed shown
shrink shrank shrunk
sing sang sung
sink sank sunk
sit sat sat
slay slew slain
sleep slept slept
slide slid slid
sling slung slung
slink slunk slunk
smell smelt smelt
smite smote smitten
speak spoke spoken
speed sped sped
spell spelt spelt
spend spent spent
spill spilt spilt
spin spun spun
spit spat spat
spoil spoilt spoilt
spring sprang sprung
stand stood stood
steal stole stolen
stick stuck stuck
sting stung stung
stink stank stunk
strew strewed strewn
stride strode stridden
strike struck struck|stricken
string strung strung
strive strove striven
swear swore sworn
sweep swept swept
swell swelled swollen
swim swam swum
swing swung swung
take took taken
teach taught taught
tear tore torn
tell told told
think thought thought
thrive throve thriven
throw threw thrown
tread trod trodden
understand understood understood
undertake undertook undertaken
undo undid undone
uphold upheld upheld
wake woke woken
wear wore worn
weave wove woven
weep wept wept
win won won
wind wound wound
withdraw withdrew withdrawn
withhold withheld withheld
withstand withstood withstood
wring wrung wrung
write wrote written
`;

/** Irregular third person singular forms. */
const THIRD_PERSON = `
have has
do does
`;

/** Irregular plurals: "singular plural". Forms that are also common verbs (leaves, lives) are left out. */
const PLURALS = `
man men
woman women
gentleman gentlemen
child children
person people
foot feet
tooth teeth
goose geese
mouse mice
louse lice
ox oxen
criterion criteria
phenomenon phenomena
cactus cacti
fungus fungi
nucleus nuclei
radius radii
stimulus stimuli
syllabus syllabi
alumnus alumni
analysis analyses
crisis crises
thesis theses
hypothesis hypotheses
diagnosis diagnoses
oasis oases
parenthesis parentheses
synopsis synopses
emphasis emphases
index indices
appendix appendices
matrix matrices
vertex vertices
bacterium bacteria
curriculum curricula
memorandum memoranda
stratum strata
larva larvae
antenna antennae
formula formulae
vertebra vertebrae
knife knives
wife wives
half halves
wolf wolves
calf calves
loaf loaves
thief thieves
shelf shelves
elf elves
self selves
scarf scarves
hoof hooves
dwarf dwarves
`;

/** Irregular comparatives and superlatives: "base comparative superlative". */
const DEGREES = `
good better best
bad worse worst
little less least
far farther|further farthest|furthest
old elder eldest
`;

const rows = (block: string) =>
  block
    .trim()
    .split("\n")
    .map((line) => line.trim().split(/\s+/u));

function build(): ReadonlyMap<string, BaseForm> {
  const map = new Map<string, BaseForm>();
  const add = (form: string, base: string, relation: BaseRelation) => {
    if (form === base) return;
    const old = map.get(form);
    // The simple past and past participle of one verb: both.
    if (old && old.base === base && old.relation !== relation) map.set(form, { base, relation: "pastBoth" });
    else if (!old) map.set(form, { base, relation });
  };
  for (const [base, pasts, participles] of rows(VERBS)) {
    for (const p of pasts.split("|")) add(p, base, "past");
    for (const p of participles.split("|")) add(p, base, "pastParticiple");
  }
  for (const [base, form] of rows(THIRD_PERSON)) add(form, base, "thirdPerson");
  for (const [base, form] of rows(PLURALS)) add(form, base, "plural");
  for (const [base, comparatives, superlatives] of rows(DEGREES)) {
    for (const c of comparatives.split("|")) add(c, base, "comparative");
    for (const s of superlatives.split("|")) add(s, base, "superlative");
  }
  return map;
}

/** Every irregular form and its base (built once). */
export const IRREGULAR_FORMS: ReadonlyMap<string, BaseForm> = build();

/** The base of an irregular English form ("went" → go, simple past), else null. */
export function irregularBase(word: string): BaseForm | null {
  return IRREGULAR_FORMS.get(word.toLowerCase()) ?? null;
}
