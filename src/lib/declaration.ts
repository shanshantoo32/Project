// The parent consent printed at the foot of the admission form. The wording is fixed
// and legally worded, so it lives here rather than in the editable notice templates.
// Both the filled form and the blank form print the same text.
export const DECLARATION_ENGLISH = 'I hereby declare that all provided information is correct. I understand that the Admission Fee and Annual Fund are strictly non-refundable under any circumstances. I undertake to pay the monthly school fee regularly on time, and in case of delay, I agree to pay any applicable late fine. Furthermore, I acknowledge that until all school dues are fully cleared, I shall not be entitled to claim any certificate (such as Birth, Character, School Leaving, or Transfer Certificate). I have read, understood, and agree to strictly abide by all school rules and regulations.';

export const DECLARATION_URDU = 'میں اقرار کرتا/کرتی ہوں کہ فارم میں درج تمام معلومات بالکل درست ہیں۔ میں بخوبی جانتا/جانتی ہوں کہ داخلہ فیس اور سالانہ فنڈ کسی بھی صورت میں ناقابلِ واپسی (Non-refundable) ہوں گے۔ میں پابند ہوں گا/ہوں گی کہ ماہانہ فیس ہر ماہ باقاعدگی سے مقررہ وقت پر ادا کروں، اور تاخیر کی صورت میں لاگو ہونے والا جرمانہ ادا کرنے کا پابند رہوں گا/گی۔ مزید برآں، جب تک اسکول کے تمام واجبات مکمل طور پر کلیئر نہ ہو جائیں، میں کسی بھی قسم کا سرٹیفکیٹ (مثلاً برتھ سرٹیفکیٹ، کریکٹر سرٹیفکیٹ، اسکول لیونگ یا ٹرانسفر سرٹیفکیٹ) حاصل کرنے کا حقدار نہیں ہوں گا/گی۔ میں نے تمام شرائط پڑھ اور سمجھ لی ہیں اور ہر حال میں اسکول کے قواعد و ضوابط کی پابندی کروں گا/گی۔';

export type ConsentLanguage = 'English' | 'Urdu' | 'Both';
