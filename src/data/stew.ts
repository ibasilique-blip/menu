import type { Variant, Preparation } from './recipeVariants'
import type { Swap } from './types'

export const stewId = 'turkey-mushrooms-mc'

// All three choices are independent. Cook the grain in the same bowl,
// add lean meat later, and keep the courgette firm.
export function stewFor(swaps: Record<string, Swap>): Preparation {
  const meat = swaps['turkey-thigh']?.toId
  const chicken = meat === 'chicken-thigh' || meat === 'chicken-breast'
  const lean = meat === 'turkey-fillet' || meat === 'chicken-breast'
  const name = lean ? (chicken ? 'Куриное филе' : 'Филе индейки')
    : chicken ? 'Филе куриного бедра' : 'Бедро индейки'
  const veg = swaps.mushrooms?.toId
  const squash = veg === 'zucchini'
  const vegetable = squash ? 'кабачком' : veg ? 'сладким перцем' : 'шампиньонами'
  const grain = swaps.potato?.toId
  const side = grain ? (grain === 'buckwheat' ? 'гречкой' : 'рисом басмати') : 'картофелем'
  const prep = squash ? 'кабачок нарежьте крупными кубиками' : veg ? 'перец нарежьте полосками' : 'шампиньоны нарежьте пластинами'
  const start = grain ? (grain === 'buckwheat' ? 'Промойте гречку' : 'Промойте рис до прозрачной воды') : 'Нарежьте картофель дольками толщиной 1,5 см'
  const first = grain ? 10 : 18
  const last = grain ? 12 : 15
  return {
    title: name + (veg === 'bell-pepper' ? ' со ' : ' с ') + vegetable + ', тимьяном и ' + side,
    cookTimeMin: 10 + (lean ? 0 : 7) + (squash ? 1 : 5) + first + last,
    steps: [
      { text: start + ', ' + prep + '. ' + name + ' без кожи и кости нарежьте кубиком 2 см.', timerMin: 10 },
      { text: 'В режиме «Жарка» разогрейте масло. ' + (lean
        ? 'Филе добавьте на последнем этапе.'
        : 'Обжарьте кусочки бедра до лёгкой корочки.'), timerMin: lean ? undefined : 7 },
      { text: (squash ? 'Оставьте кабачок на конец тушения. ' : veg ? 'Обжарьте перец. ' : 'Обжарьте грибы до испарения влаги. ') +
        'Добавьте чеснок и тимьян, перемешайте.', timerMin: squash ? 1 : 5 },
      { text: (grain ? 'Добавьте крупу и горячую воду по пропорции на пачке.' : 'Добавьте картофель и немного горячей воды для тушения.') +
        ' Учитывайте минимальный объём жидкости для чаши. Посолите, поперчите. Включите «Тушение» без давления.', timerMin: first },
      { text: (lean ? 'Выложите филе одним слоем. ' : '') + (squash ? 'Добавьте кабачок. ' : '') +
        'Продолжайте тушить под крышкой. Проверьте мягкость ' + (grain ? 'крупы' : 'картофеля') +
        ' и температуру в центре самого толстого кусочка птицы. Доведите до 74 °C.', timerMin: last },
    ],
  }
}

function option(fromId: string, toId: string, amountRatio: number, stepNote: string): Variant {
  return {
    recipeId: stewId, fromId, toId, amountRatio, stepNote,
    preparation: stewFor({ [fromId]: { toId } }),
  }
}

export const stewVariants = [
  option('turkey-thigh', 'chicken-thigh', 1, 'Самый близкий по сочности вариант. Берите мякоть без кожи и кости.'),
  option('turkey-thigh', 'turkey-fillet', 0.91, 'Постнее. Добавьте филе в конце тушения, чтобы оно осталось сочным.'),
  option('turkey-thigh', 'chicken-breast', 1, 'Нарежьте кубиком 2 см и добавьте на последнем этапе.'),
  option('mushrooms', 'zucchini', 1, 'Крупные кубики добавьте ближе к концу, чтобы они сохранили форму.'),
  option('mushrooms', 'bell-pepper', 1, 'Нарежьте полосками и слегка обжарьте с тимьяном.'),
  option('potato', 'buckwheat', 0.4, 'Вес сухой крупы. Готовьте в той же чаше, воду отмерьте по пачке.'),
  option('potato', 'rice-basmati', 0.4, 'Вес сухого риса. Промойте до прозрачной воды и тушите в той же чаше.'),
]
