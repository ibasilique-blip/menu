import type { Ingredient } from './types'

export const ingredients: Ingredient[] = [
  { id: 'spinach-fresh', name: 'Шпинат свежий', category: 'Овощи и зелень', macrosPer100g: { kcal: 23, p: 2.9, f: 0.4, c: 3.6 }, ironMgPer100g: 2.7, approxPricePerUnit: 90, shelfLifeDays: 3, standardPackGrams: 125, unit: 'г', perishable: true },
  { id: 'spinach-frozen', name: 'Шпинат мороженый', category: 'Овощи и зелень', macrosPer100g: { kcal: 23, p: 3.0, f: 0.4, c: 3.8 }, ironMgPer100g: 3.5, approxPricePerUnit: 28, shelfLifeDays: 180, standardPackGrams: 400, unit: 'г' },
  { id: 'dill', name: 'Укроп', category: 'Овощи и зелень', macrosPer100g: { kcal: 43, p: 3.5, f: 1.1, c: 7.0 }, ironMgPer100g: 6.6, approxPricePerUnit: 140, shelfLifeDays: 4, standardPackGrams: 30, unit: 'г', perishable: true },
  { id: 'carrot-grated', name: 'Морковь тёртая', category: 'Овощи и зелень', macrosPer100g: { kcal: 35, p: 1.3, f: 0.1, c: 6.9 }, ironMgPer100g: 0.3, approxPricePerUnit: 7, shelfLifeDays: 14, standardPackGrams: 1000, unit: 'г', perishable: true },
  { id: 'broccoli', name: 'Брокколи', category: 'Овощи и зелень', macrosPer100g: { kcal: 34, p: 2.8, f: 0.4, c: 6.6 }, ironMgPer100g: 0.7, hasVitaminC: true, approxPricePerUnit: 32, shelfLifeDays: 5, standardPackGrams: 400, unit: 'г', perishable: true },
  { id: 'bell-pepper', name: 'Сладкий перец', category: 'Овощи и зелень', macrosPer100g: { kcal: 27, p: 1.0, f: 0.3, c: 6.0 }, ironMgPer100g: 0.4, hasVitaminC: true, approxPricePerUnit: 28, shelfLifeDays: 7, standardPackGrams: 500, unit: 'г', perishable: true },
  { id: 'green-beans', name: 'Стручковая фасоль', category: 'Овощи и зелень', macrosPer100g: { kcal: 31, p: 1.8, f: 0.2, c: 7.0 }, ironMgPer100g: 1.0, approxPricePerUnit: 28, shelfLifeDays: 180, standardPackGrams: 400, unit: 'г' },
  { id: 'zucchini', name: 'Кабачок', category: 'Овощи и зелень', macrosPer100g: { kcal: 17, p: 1.2, f: 0.3, c: 3.1 }, ironMgPer100g: 0.4, approxPricePerUnit: 14, shelfLifeDays: 7, standardPackGrams: 600, unit: 'г', perishable: true },
  { id: 'cauliflower', name: 'Цветная капуста', category: 'Овощи и зелень', macrosPer100g: { kcal: 25, p: 1.9, f: 0.3, c: 5.0 }, ironMgPer100g: 0.4, hasVitaminC: true, approxPricePerUnit: 24, shelfLifeDays: 6, standardPackGrams: 700, unit: 'г', perishable: true },
  { id: 'tomato', name: 'Помидоры', category: 'Овощи и зелень', macrosPer100g: { kcal: 18, p: 0.9, f: 0.2, c: 3.9 }, ironMgPer100g: 0.3, hasVitaminC: true, approxPricePerUnit: 28, shelfLifeDays: 6, standardPackGrams: 500, unit: 'г', perishable: true },
  { id: 'cucumber', name: 'Огурцы', category: 'Овощи и зелень', macrosPer100g: { kcal: 15, p: 0.7, f: 0.1, c: 3.6 }, ironMgPer100g: 0.3, approxPricePerUnit: 18, shelfLifeDays: 6, standardPackGrams: 500, unit: 'г', perishable: true },
  { id: 'daikon', name: 'Дайкон', category: 'Овощи и зелень', macrosPer100g: { kcal: 18, p: 0.6, f: 0.1, c: 4.1 }, ironMgPer100g: 0.4, approxPricePerUnit: 12, shelfLifeDays: 12, standardPackGrams: 500, unit: 'г', perishable: true },
  { id: 'beet', name: 'Свёкла', category: 'Овощи и зелень', macrosPer100g: { kcal: 43, p: 1.6, f: 0.2, c: 9.6 }, ironMgPer100g: 0.8, approxPricePerUnit: 7, shelfLifeDays: 20, standardPackGrams: 1000, unit: 'г', perishable: true },
  { id: 'apple', name: 'Яблоко', category: 'Овощи и зелень', macrosPer100g: { kcal: 52, p: 0.3, f: 0.2, c: 13.8 }, ironMgPer100g: 0.1, approxPricePerUnit: 16, shelfLifeDays: 20, standardPackGrams: 180, unit: 'шт', gramsPerPiece: 180, perishable: true },
  { id: 'avocado', name: 'Авокадо', category: 'Овощи и зелень', macrosPer100g: { kcal: 160, p: 2.0, f: 14.7, c: 8.5 }, ironMgPer100g: 0.6, approxPricePerUnit: 70, shelfLifeDays: 4, standardPackGrams: 160, unit: 'шт', gramsPerPiece: 160, perishable: true },
  { id: 'napa', name: 'Пекинская капуста', category: 'Овощи и зелень', macrosPer100g: { kcal: 16, p: 1.2, f: 0.2, c: 3.2 }, ironMgPer100g: 0.3, approxPricePerUnit: 12, shelfLifeDays: 8, standardPackGrams: 800, unit: 'г', perishable: true },
  { id: 'peas', name: 'Зелёный горошек', category: 'Овощи и зелень', macrosPer100g: { kcal: 81, p: 5.4, f: 0.4, c: 14.5 }, ironMgPer100g: 1.5, approxPricePerUnit: 22, shelfLifeDays: 180, standardPackGrams: 400, unit: 'г' },
  { id: 'mushrooms', name: 'Шампиньоны', category: 'Овощи и зелень', macrosPer100g: { kcal: 22, p: 3.1, f: 0.3, c: 3.3 }, ironMgPer100g: 0.5, approxPricePerUnit: 38, shelfLifeDays: 5, standardPackGrams: 400, unit: 'г', perishable: true },
  { id: 'garlic', name: 'Чеснок', category: 'Овощи и зелень', macrosPer100g: { kcal: 149, p: 6.4, f: 0.5, c: 33.1 }, ironMgPer100g: 1.7, approxPricePerUnit: 45, shelfLifeDays: 30, standardPackGrams: 50, unit: 'зубч.', gramsPerPiece: 5 },
  { id: 'ginger', name: 'Имбирь', category: 'Овощи и зелень', macrosPer100g: { kcal: 80, p: 1.8, f: 0.8, c: 17.8 }, ironMgPer100g: 0.6, approxPricePerUnit: 55, shelfLifeDays: 14, standardPackGrams: 100, unit: 'ч. л.', gramsPerTeaspoon: 5, gramsPerTablespoon: 15, perishable: true },
  { id: 'lime', name: 'Сок лайма', category: 'Овощи и зелень', macrosPer100g: { kcal: 30, p: 0.7, f: 0.2, c: 10.5 }, ironMgPer100g: 0.6, hasVitaminC: true, approxPricePerUnit: 35, shelfLifeDays: 14, standardPackGrams: 70, unit: 'ст. л.', gramsPerTeaspoon: 5, gramsPerTablespoon: 15, perishable: true },
  { id: 'radish', name: 'Редис', category: 'Овощи и зелень', macrosPer100g: { kcal: 16, p: 0.7, f: 0.1, c: 3.4 }, ironMgPer100g: 0.3, hasVitaminC: true, approxPricePerUnit: 22, shelfLifeDays: 7, standardPackGrams: 250, unit: 'г', perishable: true },
  { id: 'corn', name: 'Кукуруза консервированная', category: 'Консервы и бобовые', macrosPer100g: { kcal: 58, p: 2.2, f: 0.4, c: 11.2 }, ironMgPer100g: 0.4, approxPricePerUnit: 28, shelfLifeDays: 720, standardPackGrams: 340, unit: 'г' },
  { id: 'potato', name: 'Картофель', category: 'Овощи и зелень', macrosPer100g: { kcal: 77, p: 2.0, f: 0.1, c: 17.0 }, ironMgPer100g: 0.8, approxPricePerUnit: 6, shelfLifeDays: 30, standardPackGrams: 1000, unit: 'г' },

  { id: 'turkey-fillet', name: 'Филе индейки', category: 'Мясо и птица', macrosPer100g: { kcal: 104, p: 24.0, f: 1.0, c: 0 }, ironMgPer100g: 0.7, approxPricePerUnit: 52, shelfLifeDays: 3, standardPackGrams: 700, unit: 'г', perishable: true },
  { id: 'turkey-thigh', name: 'Бедро индейки', category: 'Мясо и птица', macrosPer100g: { kcal: 144, p: 20.0, f: 7.0, c: 0 }, ironMgPer100g: 2.3, approxPricePerUnit: 38, shelfLifeDays: 3, standardPackGrams: 800, unit: 'г', perishable: true },
  { id: 'turkey-mince', name: 'Фарш индейки', category: 'Мясо и птица', macrosPer100g: { kcal: 150, p: 20.0, f: 8.0, c: 0 }, ironMgPer100g: 1.4, approxPricePerUnit: 48, shelfLifeDays: 2, standardPackGrams: 500, unit: 'г', perishable: true },
  // Boneless skinless chicken thigh, raw, USDA FoodData Central 2646171.
  { id: 'chicken-thigh', name: 'Филе куриного бедра', category: 'Мясо и птица', macrosPer100g: { kcal: 144, p: 18.6, f: 7.92, c: 0 }, ironMgPer100g: 0.602, approxPricePerUnit: 40, shelfLifeDays: 2, standardPackGrams: 800, unit: 'г', perishable: true },
  { id: 'chicken-breast', name: 'Куриное филе', category: 'Мясо и птица', macrosPer100g: { kcal: 110, p: 23.1, f: 1.2, c: 0 }, ironMgPer100g: 0.4, approxPricePerUnit: 40, shelfLifeDays: 3, standardPackGrams: 800, unit: 'г', perishable: true },
  { id: 'beef-lean', name: 'Говядина постная', category: 'Мясо и птица', macrosPer100g: { kcal: 158, p: 26.0, f: 6.0, c: 0 }, ironMgPer100g: 2.6, approxPricePerUnit: 82, shelfLifeDays: 3, standardPackGrams: 600, unit: 'г', perishable: true },
  { id: 'beef-mince', name: 'Фарш говяжий постный', category: 'Мясо и птица', macrosPer100g: { kcal: 176, p: 20.0, f: 10.0, c: 0 }, ironMgPer100g: 2.5, approxPricePerUnit: 72, shelfLifeDays: 2, standardPackGrams: 500, unit: 'г', perishable: true },

  { id: 'hake', name: 'Хек', category: 'Рыба и морепродукты', macrosPer100g: { kcal: 86, p: 16.6, f: 2.2, c: 0 }, ironMgPer100g: 0.5, approxPricePerUnit: 34, shelfLifeDays: 2, standardPackGrams: 800, unit: 'г', perishable: true },
  { id: 'pollock', name: 'Минтай', category: 'Рыба и морепродукты', macrosPer100g: { kcal: 72, p: 15.9, f: 0.9, c: 0 }, ironMgPer100g: 0.5, approxPricePerUnit: 28, shelfLifeDays: 2, standardPackGrams: 800, unit: 'г', perishable: true },
  { id: 'redfish', name: 'Красный окунь', category: 'Рыба и морепродукты', macrosPer100g: { kcal: 109, p: 18.2, f: 3.6, c: 0 }, ironMgPer100g: 0.4, approxPricePerUnit: 68, shelfLifeDays: 2, standardPackGrams: 700, unit: 'г', perishable: true },
  { id: 'cod', name: 'Треска', category: 'Рыба и морепродукты', macrosPer100g: { kcal: 82, p: 17.8, f: 0.7, c: 0 }, ironMgPer100g: 0.4, approxPricePerUnit: 62, shelfLifeDays: 2, standardPackGrams: 700, unit: 'г', perishable: true },
  { id: 'tilapia', name: 'Тилапия', category: 'Рыба и морепродукты', macrosPer100g: { kcal: 96, p: 20.1, f: 1.7, c: 0 }, ironMgPer100g: 0.6, approxPricePerUnit: 46, shelfLifeDays: 2, standardPackGrams: 700, unit: 'г', perishable: true },
  { id: 'pink-salmon', name: 'Горбуша', category: 'Рыба и морепродукты', macrosPer100g: { kcal: 140, p: 20.5, f: 6.5, c: 0 }, ironMgPer100g: 0.8, approxPricePerUnit: 52, shelfLifeDays: 2, standardPackGrams: 800, unit: 'г', perishable: true },
  { id: 'chum', name: 'Кета', category: 'Рыба и морепродукты', macrosPer100g: { kcal: 138, p: 20.0, f: 6.0, c: 0 }, ironMgPer100g: 0.6, approxPricePerUnit: 58, shelfLifeDays: 2, standardPackGrams: 800, unit: 'г', perishable: true },
  { id: 'pike-perch', name: 'Судак', category: 'Рыба и морепродукты', macrosPer100g: { kcal: 84, p: 18.4, f: 1.1, c: 0 }, ironMgPer100g: 0.5, approxPricePerUnit: 74, shelfLifeDays: 2, standardPackGrams: 700, unit: 'г', perishable: true },
  { id: 'tuna-can', name: 'Тунец в собственном соку', category: 'Рыба и морепродукты', macrosPer100g: { kcal: 96, p: 21.0, f: 1.0, c: 0 }, ironMgPer100g: 1.3, approxPricePerUnit: 85, shelfLifeDays: 720, standardPackGrams: 185, unit: 'г' },
  { id: 'squid', name: 'Кальмар', category: 'Рыба и морепродукты', macrosPer100g: { kcal: 92, p: 15.6, f: 1.4, c: 3.1 }, ironMgPer100g: 0.9, approxPricePerUnit: 48, shelfLifeDays: 90, standardPackGrams: 500, unit: 'г' },
  { id: 'shrimp', name: 'Креветки', category: 'Рыба и морепродукты', macrosPer100g: { kcal: 85, p: 18.0, f: 1.0, c: 0.8 }, ironMgPer100g: 0.5, approxPricePerUnit: 105, shelfLifeDays: 90, standardPackGrams: 500, unit: 'г' },
  { id: 'mussels', name: 'Мидии', category: 'Рыба и морепродукты', macrosPer100g: { kcal: 86, p: 11.9, f: 2.2, c: 3.7 }, ironMgPer100g: 6.7, approxPricePerUnit: 52, shelfLifeDays: 90, standardPackGrams: 400, unit: 'г' },

  { id: 'bulgur', name: 'Булгур', category: 'Крупы и паста', macrosPer100g: { kcal: 342, p: 12.3, f: 1.3, c: 75.9 }, ironMgPer100g: 2.5, approxPricePerUnit: 18, shelfLifeDays: 365, standardPackGrams: 500, unit: 'г' },
  { id: 'rice-basmati', name: 'Рис басмати', category: 'Крупы и паста', macrosPer100g: { kcal: 350, p: 7.5, f: 0.6, c: 78.0 }, ironMgPer100g: 0.8, approxPricePerUnit: 16, shelfLifeDays: 365, standardPackGrams: 800, unit: 'г' },
  { id: 'buckwheat', name: 'Гречка', category: 'Крупы и паста', macrosPer100g: { kcal: 343, p: 13.3, f: 3.4, c: 71.5 }, ironMgPer100g: 6.7, approxPricePerUnit: 12, shelfLifeDays: 365, standardPackGrams: 800, unit: 'г' },
  { id: 'soba', name: 'Лапша соба', category: 'Крупы и паста', macrosPer100g: { kcal: 336, p: 14.4, f: 0.7, c: 70.0 }, ironMgPer100g: 2.7, approxPricePerUnit: 38, shelfLifeDays: 365, standardPackGrams: 300, unit: 'г' },
  { id: 'couscous', name: 'Кускус', category: 'Крупы и паста', macrosPer100g: { kcal: 376, p: 12.8, f: 0.6, c: 77.4 }, ironMgPer100g: 1.1, approxPricePerUnit: 22, shelfLifeDays: 365, standardPackGrams: 500, unit: 'г' },
  { id: 'pasta', name: 'Паста', category: 'Крупы и паста', macrosPer100g: { kcal: 350, p: 12.0, f: 1.5, c: 71.0 }, ironMgPer100g: 1.3, approxPricePerUnit: 12, shelfLifeDays: 365, standardPackGrams: 450, unit: 'г' },
  { id: 'lentils', name: 'Чечевица', category: 'Крупы и паста', macrosPer100g: { kcal: 352, p: 24.6, f: 1.1, c: 63.4 }, ironMgPer100g: 7.5, approxPricePerUnit: 16, shelfLifeDays: 365, standardPackGrams: 450, unit: 'г' },

  { id: 'white-beans', name: 'Белая фасоль консервированная', category: 'Консервы и бобовые', macrosPer100g: { kcal: 91, p: 6.0, f: 0.5, c: 15.0 }, ironMgPer100g: 2.0, approxPricePerUnit: 22, shelfLifeDays: 720, standardPackGrams: 400, unit: 'г' },
  { id: 'chickpeas', name: 'Нут консервированный', category: 'Консервы и бобовые', macrosPer100g: { kcal: 119, p: 7.0, f: 2.4, c: 16.0 }, ironMgPer100g: 2.9, approxPricePerUnit: 24, shelfLifeDays: 720, standardPackGrams: 400, unit: 'г' },
  { id: 'red-beans', name: 'Красная фасоль консервированная', category: 'Консервы и бобовые', macrosPer100g: { kcal: 99, p: 6.7, f: 0.5, c: 16.6 }, ironMgPer100g: 2.2, approxPricePerUnit: 22, shelfLifeDays: 720, standardPackGrams: 400, unit: 'г' },
  { id: 'olives', name: 'Оливки', category: 'Консервы и бобовые', macrosPer100g: { kcal: 115, p: 0.8, f: 10.7, c: 6.3 }, ironMgPer100g: 0.5, approxPricePerUnit: 55, shelfLifeDays: 365, standardPackGrams: 300, unit: 'г' },
  { id: 'tomato-paste', name: 'Томатная паста', category: 'Консервы и бобовые', macrosPer100g: { kcal: 82, p: 4.3, f: 0.5, c: 18.9 }, ironMgPer100g: 3.0, hasVitaminC: true, approxPricePerUnit: 28, shelfLifeDays: 365, standardPackGrams: 270, unit: 'ст. л.', gramsPerTeaspoon: 8, gramsPerTablespoon: 16 },
  { id: 'tomatoes-canned', name: 'Томаты в собственном соку', category: 'Консервы и бобовые', macrosPer100g: { kcal: 20, p: 1.0, f: 0.2, c: 3.5 }, ironMgPer100g: 0.6, hasVitaminC: true, approxPricePerUnit: 18, shelfLifeDays: 720, standardPackGrams: 400, unit: 'г' },

  { id: 'bryndza', name: 'Брынза', category: 'Сыр и молочное', macrosPer100g: { kcal: 260, p: 17.9, f: 20.1, c: 0.4 }, ironMgPer100g: 0.4, isCalciumBlocker: true, approxPricePerUnit: 68, shelfLifeDays: 14, standardPackGrams: 250, unit: 'г', perishable: true },
  { id: 'feta', name: 'Фета нежирная', category: 'Сыр и молочное', macrosPer100g: { kcal: 210, p: 16.0, f: 15.0, c: 1.0 }, ironMgPer100g: 0.7, isCalciumBlocker: true, approxPricePerUnit: 78, shelfLifeDays: 14, standardPackGrams: 200, unit: 'г', perishable: true },
  { id: 'mozzarella', name: 'Моцарелла', category: 'Сыр и молочное', macrosPer100g: { kcal: 240, p: 18.0, f: 18.0, c: 1.0 }, ironMgPer100g: 0.2, isCalciumBlocker: true, approxPricePerUnit: 72, shelfLifeDays: 10, standardPackGrams: 125, unit: 'г', perishable: true },
  { id: 'egg', name: 'Яйцо', category: 'Сыр и молочное', macrosPer100g: { kcal: 157, p: 12.7, f: 11.5, c: 0.7 }, ironMgPer100g: 1.8, approxPricePerUnit: 12, shelfLifeDays: 21, standardPackGrams: 10, unit: 'шт', gramsPerPiece: 55 },

  { id: 'soy', name: 'Соевый соус', category: 'Соусы и специи', macrosPer100g: { kcal: 53, p: 8.0, f: 0.1, c: 4.9 }, ironMgPer100g: 2.0, approxPricePerUnit: 22, shelfLifeDays: 365, standardPackGrams: 250, unit: 'ст. л.', gramsPerTeaspoon: 5, gramsPerTablespoon: 15 },
  { id: 'honey', name: 'Мёд', category: 'Соусы и специи', macrosPer100g: { kcal: 329, p: 0.3, f: 0, c: 81.5 }, ironMgPer100g: 0.4, approxPricePerUnit: 45, shelfLifeDays: 720, standardPackGrams: 250, unit: 'ст. л.', gramsPerTeaspoon: 7, gramsPerTablespoon: 21 },
  { id: 'mustard', name: 'Горчица', category: 'Соусы и специи', macrosPer100g: { kcal: 143, p: 8.0, f: 10.0, c: 6.0 }, ironMgPer100g: 1.6, approxPricePerUnit: 28, shelfLifeDays: 180, standardPackGrams: 160, unit: 'ст. л.', gramsPerTeaspoon: 5, gramsPerTablespoon: 15 },
  { id: 'coconut-milk', name: 'Кокосовое молоко лёгкое', category: 'Соусы и специи', macrosPer100g: { kcal: 72, p: 0.7, f: 6.5, c: 2.8 }, ironMgPer100g: 0.3, approxPricePerUnit: 38, shelfLifeDays: 365, standardPackGrams: 400, unit: 'мл' },
  { id: 'olive-oil', name: 'Оливковое масло', category: 'Соусы и специи', macrosPer100g: { kcal: 884, p: 0, f: 100, c: 0 }, ironMgPer100g: 0.6, approxPricePerUnit: 85, shelfLifeDays: 365, standardPackGrams: 500, unit: 'ст. л.', gramsPerTeaspoon: 5, gramsPerTablespoon: 15 },
  { id: 'oil', name: 'Растительное масло', category: 'Соусы и специи', macrosPer100g: { kcal: 899, p: 0, f: 99.9, c: 0 }, ironMgPer100g: 0.0, approxPricePerUnit: 14, shelfLifeDays: 365, standardPackGrams: 1000, unit: 'ст. л.', gramsPerTeaspoon: 5, gramsPerTablespoon: 15 },
  { id: 'sesame-oil', name: 'Кунжутное масло', category: 'Соусы и специи', macrosPer100g: { kcal: 884, p: 0, f: 100, c: 0 }, ironMgPer100g: 0.0, approxPricePerUnit: 95, shelfLifeDays: 365, standardPackGrams: 250, unit: 'ст. л.', gramsPerTeaspoon: 5, gramsPerTablespoon: 15 },
  { id: 'sesame', name: 'Кунжут', category: 'Соусы и специи', macrosPer100g: { kcal: 573, p: 17.7, f: 49.7, c: 23.4 }, ironMgPer100g: 14.5, approxPricePerUnit: 48, shelfLifeDays: 180, standardPackGrams: 100, unit: 'ч. л.', gramsPerTeaspoon: 3, gramsPerTablespoon: 9 },
  { id: 'apple-vinegar', name: 'Яблочный уксус', category: 'Соусы и специи', macrosPer100g: { kcal: 21, p: 0, f: 0, c: 0.9 }, ironMgPer100g: 0.2, approxPricePerUnit: 16, shelfLifeDays: 720, standardPackGrams: 250, unit: 'ст. л.', gramsPerTeaspoon: 5, gramsPerTablespoon: 15 },
  { id: 'balsamic', name: 'Бальзамический уксус', category: 'Соусы и специи', macrosPer100g: { kcal: 88, p: 0.5, f: 0, c: 17.0 }, ironMgPer100g: 0.5, approxPricePerUnit: 42, shelfLifeDays: 720, standardPackGrams: 250, unit: 'ст. л.', gramsPerTeaspoon: 5, gramsPerTablespoon: 15 },
  { id: 'curry', name: 'Карри', category: 'Соусы и специи', macrosPer100g: { kcal: 325, p: 14.3, f: 14.0, c: 55.8 }, ironMgPer100g: 19.0, approxPricePerUnit: 90, shelfLifeDays: 365, standardPackGrams: 20, unit: 'ч. л.', gramsPerTeaspoon: 2.5, gramsPerTablespoon: 7.5 },
  { id: 'turmeric', name: 'Куркума', category: 'Соусы и специи', macrosPer100g: { kcal: 312, p: 9.7, f: 3.3, c: 67.1 }, ironMgPer100g: 41.4, approxPricePerUnit: 70, shelfLifeDays: 365, standardPackGrams: 20, unit: 'ч. л.', gramsPerTeaspoon: 2.5, gramsPerTablespoon: 7.5 },
  { id: 'cumin', name: 'Зира', category: 'Соусы и специи', macrosPer100g: { kcal: 375, p: 17.8, f: 22.3, c: 44.2 }, ironMgPer100g: 66.4, approxPricePerUnit: 80, shelfLifeDays: 365, standardPackGrams: 20, unit: 'ч. л.', gramsPerTeaspoon: 2.5, gramsPerTablespoon: 7.5 },
  { id: 'thyme', name: 'Тимьян сушёный', category: 'Соусы и специи', macrosPer100g: { kcal: 101, p: 5.6, f: 1.7, c: 24.5 }, ironMgPer100g: 123.6, approxPricePerUnit: 120, shelfLifeDays: 365, standardPackGrams: 10, unit: 'ч. л.', gramsPerTeaspoon: 1, gramsPerTablespoon: 3 },
  { id: 'oregano', name: 'Орегано', category: 'Соусы и специи', macrosPer100g: { kcal: 265, p: 9.0, f: 4.3, c: 68.9 }, ironMgPer100g: 36.8, approxPricePerUnit: 110, shelfLifeDays: 365, standardPackGrams: 10, unit: 'ч. л.', gramsPerTeaspoon: 1, gramsPerTablespoon: 3 },
  { id: 'paprika', name: 'Паприка', category: 'Соусы и специи', macrosPer100g: { kcal: 282, p: 14.1, f: 12.9, c: 53.9 }, ironMgPer100g: 21.1, approxPricePerUnit: 70, shelfLifeDays: 365, standardPackGrams: 20, unit: 'ч. л.', gramsPerTeaspoon: 2.5, gramsPerTablespoon: 7.5 },
  { id: 'chili', name: 'Перец чили хлопья', category: 'Соусы и специи', macrosPer100g: { kcal: 282, p: 12.0, f: 14.0, c: 50.0 }, ironMgPer100g: 17.3, approxPricePerUnit: 90, shelfLifeDays: 365, standardPackGrams: 15, unit: 'ч. л.', gramsPerTeaspoon: 1.5, gramsPerTablespoon: 4.5 },
  { id: 'salt', name: 'Соль', category: 'Соусы и специи', macrosPer100g: { kcal: 0, p: 0, f: 0, c: 0 }, ironMgPer100g: 0.0, approxPricePerUnit: 2, shelfLifeDays: 999, standardPackGrams: 500, unit: 'ч. л.', gramsPerTeaspoon: 6, gramsPerTablespoon: 18 },
  { id: 'black-pepper', name: 'Чёрный перец', category: 'Соусы и специи', macrosPer100g: { kcal: 251, p: 10.4, f: 3.3, c: 63.9 }, ironMgPer100g: 9.7, approxPricePerUnit: 80, shelfLifeDays: 365, standardPackGrams: 20, unit: 'ч. л.', gramsPerTeaspoon: 2.3, gramsPerTablespoon: 7 },
  { id: 'red-lentils', name: 'Чечевица красная', category: 'Крупы и паста', macrosPer100g: { kcal: 358, p: 23.9, f: 2.2, c: 63.1 }, ironMgPer100g: 7.5, approxPricePerUnit: 18, shelfLifeDays: 365, standardPackGrams: 450, unit: 'г' },
  { id: 'pumpkin-seeds', name: 'Тыквенные семечки', category: 'Соусы и специи', macrosPer100g: { kcal: 559, p: 30.2, f: 49.1, c: 10.7 }, ironMgPer100g: 8.8, approxPricePerUnit: 42, shelfLifeDays: 180, standardPackGrams: 200, unit: 'г' },
  { id: 'flour', name: 'Мука', category: 'Соусы и специи', macrosPer100g: { kcal: 364, p: 10.3, f: 1.0, c: 76.3 }, ironMgPer100g: 1.2, approxPricePerUnit: 6, shelfLifeDays: 180, standardPackGrams: 1000, unit: 'г' },

  { id: 'beet-cooked', name: 'Свёкла варёная', category: 'Овощи и зелень', macrosPer100g: { kcal: 49, p: 1.8, f: 0.1, c: 10.0 }, ironMgPer100g: 0.8, approxPricePerUnit: 12, shelfLifeDays: 5, standardPackGrams: 500, unit: 'г', perishable: true },
  { id: 'horseradish', name: 'Хрен', category: 'Соусы и специи', macrosPer100g: { kcal: 59, p: 3.2, f: 0.4, c: 10.5 }, ironMgPer100g: 0.8, approxPricePerUnit: 45, shelfLifeDays: 30, standardPackGrams: 100, unit: 'ч. л.', gramsPerTeaspoon: 5, gramsPerTablespoon: 15 },
  { id: 'truffle-oil', name: 'Трюфельное масло', category: 'Соусы и специи', macrosPer100g: { kcal: 884, p: 0, f: 100, c: 0 }, ironMgPer100g: 0.4, approxPricePerUnit: 220, shelfLifeDays: 365, standardPackGrams: 250, unit: 'ч. л.', gramsPerTeaspoon: 5, gramsPerTablespoon: 15 },
  { id: 'pesto', name: 'Песто', category: 'Соусы и специи', macrosPer100g: { kcal: 420, p: 5.0, f: 42.0, c: 6.0 }, ironMgPer100g: 1.6, approxPricePerUnit: 95, shelfLifeDays: 20, standardPackGrams: 190, unit: 'ст. л.', gramsPerTeaspoon: 5, gramsPerTablespoon: 15, perishable: true },
  { id: 'mustard-grainy', name: 'Горчица зернистая', category: 'Соусы и специи', macrosPer100g: { kcal: 140, p: 8.5, f: 9.0, c: 7.0 }, ironMgPer100g: 1.5, approxPricePerUnit: 38, shelfLifeDays: 180, standardPackGrams: 160, unit: 'ст. л.', gramsPerTeaspoon: 5, gramsPerTablespoon: 15 },
  { id: 'ptitim', name: 'Птитим', category: 'Крупы и паста', macrosPer100g: { kcal: 360, p: 12.0, f: 1.5, c: 73.0 }, ironMgPer100g: 1.4, approxPricePerUnit: 28, shelfLifeDays: 365, standardPackGrams: 400, unit: 'г' },
  { id: 'rice-round', name: 'Рис круглый', category: 'Крупы и паста', macrosPer100g: { kcal: 344, p: 6.7, f: 0.7, c: 78.9 }, ironMgPer100g: 0.8, approxPricePerUnit: 12, shelfLifeDays: 365, standardPackGrams: 800, unit: 'г' },
  { id: 'spaghetti', name: 'Спагетти', category: 'Крупы и паста', macrosPer100g: { kcal: 350, p: 12.0, f: 1.5, c: 71.0 }, ironMgPer100g: 1.3, approxPricePerUnit: 14, shelfLifeDays: 365, standardPackGrams: 450, unit: 'г' },
  { id: 'fusilli', name: 'Фузилли', category: 'Крупы и паста', macrosPer100g: { kcal: 350, p: 12.0, f: 1.5, c: 71.0 }, ironMgPer100g: 1.3, approxPricePerUnit: 14, shelfLifeDays: 365, standardPackGrams: 450, unit: 'г' },
  { id: 'fish-head-bones', name: 'Рыбья голова и кости для супа', category: 'Рыба и морепродукты', macrosPer100g: { kcal: 90, p: 14.0, f: 3.5, c: 0 }, ironMgPer100g: 0.6, approxPricePerUnit: 12, shelfLifeDays: 60, standardPackGrams: 600, unit: 'г' },
  { id: 'turkey-bones', name: 'Индюшиные кости и мясо для супа', category: 'Мясо и птица', macrosPer100g: { kcal: 140, p: 18.0, f: 7.0, c: 0 }, ironMgPer100g: 1.6, approxPricePerUnit: 18, shelfLifeDays: 90, standardPackGrams: 700, unit: 'г' },
  { id: 'meatballs-frozen', name: 'Фрикадельки готовые', category: 'Мясо и птица', macrosPer100g: { kcal: 190, p: 16.0, f: 12.0, c: 4.0 }, ironMgPer100g: 2.0, approxPricePerUnit: 55, shelfLifeDays: 90, standardPackGrams: 400, unit: 'г' },
]

export const ingredientById = new Map(ingredients.map((item) => [item.id, item]))

export function getIngredient(id: string): Ingredient {
  const item = ingredientById.get(id)
  if (!item) throw new Error(`Неизвестный продукт: ${id}`)
  return item
}

export function findIngredient(id: string): Ingredient | undefined {
  return ingredientById.get(id)
}

export function findIngredientByName(name: string): Ingredient | undefined {
  const needle = name.trim().toLocaleLowerCase('ru-RU')
  return ingredients.find((item) => item.name.toLocaleLowerCase('ru-RU') === needle)
}
