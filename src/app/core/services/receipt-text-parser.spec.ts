import { parseReceiptOcrText } from './receipt-text-parser';

describe('parseReceiptOcrText', () => {
  describe('merchant extraction', () => {
    it('should use the first non-empty line as merchant', () => {
      const result = parseReceiptOcrText('Starbucks Coffee\n123 Main St\nTotal: $5.50');
      expect(result.merchant).toBe('Starbucks Coffee');
    });

    it('should fall back to Unknown Merchant for empty text', () => {
      const result = parseReceiptOcrText('');
      expect(result.merchant).toBe('Unknown Merchant');
    });

    it('should keep a merchant name in its own script', () => {
      const result = parseReceiptOcrText('스타벅스 강남점\n합계 ₩12,500');
      expect(result.merchant).toBe('스타벅스 강남점');
    });
  });

  describe('amount extraction', () => {
    it('should extract amount after a total keyword', () => {
      const result = parseReceiptOcrText('Shop\nTotal: $12.34');
      expect(result.amount).toBe(12.34);
    });

    it('should extract amount with thousand separators', () => {
      const result = parseReceiptOcrText('Shop\nTOTAL ¥1,200');
      expect(result.amount).toBe(1200);
    });

    it('should extract amount from a currency symbol pattern', () => {
      const result = parseReceiptOcrText('Shop\n€44.90');
      expect(result.amount).toBe(44.9);
    });

    it('should extract amount with a currency suffix', () => {
      const result = parseReceiptOcrText('Shop\n800 円');
      expect(result.amount).toBe(800);
    });

    it('should read an amount written with a comma decimal separator', () => {
      const result = parseReceiptOcrText('Bäckerei\nSumme 1.234,56 EUR');
      expect(result.amount).toBe(1234.56);
    });

    it('should prefer the largest figure the receipt marks as money', () => {
      const result = parseReceiptOcrText('Cafe\nLatte $4.50\nMuffin $3.00\nTotal $7.50');
      expect(result.amount).toBe(7.5);
    });

    it('should read an amount in a script with no keyword the parser knows', () => {
      const result = parseReceiptOcrText('스타벅스 강남점\n합계 ₩12,500\n카드결제 ₩12,500');
      expect(result.amount).toBe(12500);
    });

    it('should ignore phone and receipt numbers when picking the amount', () => {
      const result = parseReceiptOcrText('Shop\nTEL 0312345678\nRECEIPT 000123456\n480');
      expect(result.amount).toBe(480);
    });

    it('should return 0 when no amount is present', () => {
      const result = parseReceiptOcrText('Shop\nThanks for visiting');
      expect(result.amount).toBe(0);
    });

    describe('beside a price', () => {
      const read = (amount: number, amountConfidence: number) =>
        jasmine.objectContaining({ amount, amountConfidence });

      it('reads a count, a size or a code beside a price as no part of the money', () => {
        const cases: [text: string, amount: number][] = [
          ['Shop\nSKU 1234 $1.45\nTotal $1.45', 1.45],
          ['Shop\nPack of 24 $5\nTotal $5', 5],
          ['店\n緑茶 500ml ¥151\n合計 ¥151', 151],
          ['Shop\nTotal $25.00\nVISA 1234 $25.00', 25],
        ];
        for (const [text, amount] of cases) {
          expect(parseReceiptOcrText(text)).withContext(text).toEqual(read(amount, 0.8));
        }
      });

      it('reads a whole number as money where a sign touches it, where nothing else on its line is money, or where it repeats that money', () => {
        const cases: [text: string, amount: number][] = [
          ['Shop\nTotal ¥1,280', 1280],
          ['가게\n합계 ₩5,900', 5900],
          ['Shop\nTotal ¥  480', 480],
          ['店\n¥ 合計 480', 480],
          ['Shop\nTotal 15 USD', 15],
          ['Shop\nTOTAL 100 CASH $100.00', 100],
          ['店\n合計 980 (内税 ¥72)', 980],
          ['Laden\nSumme 12 € 3 Artikel', 12],
          ['Shop\nCoffee $ 4\nMuffin $ 4\nTotal 2 $ 8', 8],
          ['店\nおにぎり ¥ 150\nお茶 ¥ 150\n合計 2 ¥ 300', 300],
          ['Shop\nTOTAL 2 $ 15', 15],
          ['Shop\nCoffee 2 $ 5', 5],
        ];
        for (const [text, amount] of cases) {
          expect(parseReceiptOcrText(text)).withContext(text).toEqual(read(amount, 0.8));
        }
      });

      it('gives a sign spaced between two bare figures to the one the receipt prints again as money on another line', () => {
        for (const text of ['Shop\nItem 24 $ 5\nTotal $ 5', 'Shop\nItem 24 $ 5\nTotal $5', 'Shop\nItem 24 $ 5\nTotal 5.00 $']) {
          const result = parseReceiptOcrText(text);
          expect(result).withContext(text).toEqual(read(5, 0.8));
          expect('amountDemotion' in result).withContext(text).toBeFalse();
        }
        expect(parseReceiptOcrText('Shop\nItem 2 $ 5\nItem 2 $ 3\nTotal $ 8')).toEqual(read(8, 0.8));
      });

      it('reads the larger of two bare figures a sign is spaced between where neither is printed again, the known gap', () => {
        expect(parseReceiptOcrText('Shop\nItem 24 $ 5')).toEqual(read(24, 0.8));
        expect(parseReceiptOcrText('Shop\nItem 24 $\n5\nTotal $\n5')).toEqual(read(24, 0.8));
      });

      it("reads the figure a sign or the receipt's code touches as the money, and the bare one beside it as a count", () => {
        const cases: [text: string, amount: number][] = [
          ['Laden\nBrot 2,10 € 3', 2.1],
          ['Shop\nPack 24 15 USD', 15],
          ['Shop\nUSD 15 Pack 24', 15],
        ];
        for (const [text, amount] of cases) {
          expect(parseReceiptOcrText(text))
            .withContext(text)
            .toEqual(jasmine.objectContaining({ amount, amountConfidence: 0.6, amountDemotion: 'count' }));
        }
      });

      it('grades a figure read under a larger count where nothing else in its tier prints it', () => {
        const cases: [text: string, amount: number][] = [
          ['Shop\nRoom 412 $89.00', 89],
          ['Shop\nRoom 412 $89.00\nTax $8.90\nTotal $97.90', 97.9],
          ['Shop\nEggs 12 $4.99\nMilk 1 $3.49\nTotal $8.48', 8.48],
          ['Shop\nWater 500ml $288\nTea $100\nTotal 388 Card $388', 388],
        ];
        for (const [text, amount] of cases) {
          expect(parseReceiptOcrText(text))
            .withContext(text)
            .toEqual(jasmine.objectContaining({ amount, amountConfidence: 0.6, amountDemotion: 'count' }));
        }
      });

      it('grades a total under a tax or tip rate printed as a percent, the rate a count that might have been the total, the known gap', () => {
        const cases: [text: string, amount: number][] = [
          ['Diner\nFood $12.00\nTip 18% $2.16\nTotal $14.16', 14.16],
          ['Tesco\nMilk £1.20\nBread £1.10\nVAT 20% £0.38\nTotal £2.30', 2.3],
          ['Shop\nTax 8% $0.40\nTotal $5.40', 5.4],
        ];
        for (const [text, amount] of cases) {
          expect(parseReceiptOcrText(text))
            .withContext(text)
            .toEqual(jasmine.objectContaining({ amount, amountConfidence: 0.6, amountDemotion: 'count' }));
        }
      });

      it('reads a total printed bare under a tax or tip rate as another figure, flagged only by the rate, the known gap', () => {
        const cases: [text: string, amount: number][] = [
          ['Shop\nTax 8% $0.96\nTotal 12', 0.96],
          ['Shop\nTax 8% $0.40\nTotal 5.40', 0.4],
        ];
        for (const [text, amount] of cases) {
          expect(parseReceiptOcrText(text))
            .withContext(text)
            .toEqual(jasmine.objectContaining({ amount, amountConfidence: 0.6, amountDemotion: 'count' }));
        }
      });

      it('keeps a price printed again in its tier at the tier grade when its count stands right before it', () => {
        expect(parseReceiptOcrText('Shop\nPack of 24 $5.00\nTotal $5.00')).toEqual(read(5, 0.8));
      });

      it('reads a total printed bare beside a smaller figure as that figure, graded under the bar, the known gap', () => {
        const cases: [text: string, amount: number][] = [
          ['Shop\nTotal 1280 Tax ¥116', 116],
          ['Shop\nTotal 12 Tax $0.96', 0.96],
          ['Shop\nBurger $8.00\nFries $3.04\nTotal 12 Tax $0.96', 8],
          ['店\n合計 1280 内税 ¥116\n内消費税等 ¥116', 116],
          ['Shop\nItem $8.00\nSubtotal $8.00\nTotal 9 Tax $1.00', 8],
          ['Shop\nItem $8.00\nSubtotal $8.00\nTotal 9, Tax $1.00', 8],
          ['Shop\nTotal 12 / Tax $0.96\nTax $0.96', 0.96],
          ['店\n合計 980円 内税 ¥72\n内消費税等 ¥72', 72],
          ['가게\n합계 900원 부가세 ₩82\n부가세 ₩82', 82],
          ['Shop\nTotal 12 ... Tax $0.96\nTax $0.96', 0.96],
          ['Shop\nTotal 120 8% Tax $9.60\nTax $9.60', 9.6],
          ['Shop\nTotal 120 8％ Tax $9.60\nTax $9.60', 9.6],
          ['店\n合計 1280 10％ 内税 ¥116\n内消費税等 ¥116', 116],
          ['Shop\nItem $8.00\nSubtotal $8.00\nTax $1.00 Total 9', 8],
          ['店\n内税 ¥72 合計 980\n内消費税等 ¥72', 72],
          ['가게\n부가세 ₩82 합계 900\n부가세 ₩82', 82],
        ];
        for (const [text, amount] of cases) {
          expect(parseReceiptOcrText(text)).withContext(text).toEqual(read(amount, 0.6));
        }
      });

      it('reads a total printed bare beside a smaller figure with no word between them as that figure, unflagged where the smaller or the read one is printed again, the known gap', () => {
        const cases: [text: string, amount: number][] = [
          ['Shop\nTotal 12 $0.96\nTax $0.96', 0.96],
          ['Shop\nTotal 12 = $0.96\nTax $0.96', 0.96],
          ['Shop\nTotal 12 8% $0.96\nTax $0.96', 0.96],
        ];
        for (const [text, amount] of cases) {
          expect(parseReceiptOcrText(text)).withContext(text).toEqual(read(amount, 0.8));
        }
      });

      it('grades the figure read under the bar where it and another figure of its tier add up to a larger count', () => {
        expect(parseReceiptOcrText('Shop\nItem $11.04\nSubtotal $11.04\nTotal 12 $0.96')).toEqual(
          jasmine.objectContaining({ amount: 11.04, amountConfidence: 0.6, amountDemotion: 'count' }),
        );
        expect(parseReceiptOcrText('Shop\nPack 12 $0.96\nTotal $0.96')).toEqual(read(0.96, 0.8));
        expect(parseReceiptOcrText('Shop\nPack of 24 $5.00\nTotal $5.00')).toEqual(read(5, 0.8));
        expect(parseReceiptOcrText('Shop\nItem 3 $2.00\nTotal $5.00')).toEqual(read(5, 0.8));
        expect(parseReceiptOcrText('Shop\nItem 12 $6.00\nTotal $6.00')).toEqual(read(6, 0.8));
      });

      it('flags a right total where a count on a priced line happens to be the total plus that price, the known gap', () => {
        expect(parseReceiptOcrText('Shop\nItem 13 $1.00\nTotal $12.00\nCard $12.00')).toEqual(
          jasmine.objectContaining({ amount: 12, amountConfidence: 0.6, amountDemotion: 'count' }),
        );
      });

      it('pairs a total or a change printed bare with the cash it was change for', () => {
        const cases: [text: string, amount: number, amountConfidence: number][] = [
          ['店\n合計 538 お預り ¥1,000 お釣り ¥462', 538, 0.6],
          ['店\n合計 538 ¥1,000 ¥462', 538, 0.6],
          ['Shop\nTotal 12 Tax $0.96\nCash $20.00\nChange $8.00', 12, 0.6],
          ['Shop\nTax $0.96 Total 12\nCash $20.00\nChange $8.00', 12, 0.6],
          ['店\n合計 538 内税 ¥39\nお預り ¥1,000\nお釣り ¥462', 538, 0.6],
          ['Shop\nTotal $12.00\nCash $20.00 Change 8', 12, 0.6],
          ['Shop\nTotal 12 $0.96\nCash $20.00\nChange $8.00', 12, 0.6],
          ['Shop\nItem 2 $3.00\nTotal $5.00', 5, 0.8],
          ['Shop\nItem 3 $2.00\nTotal $5.00', 5, 0.8],
        ];
        for (const [text, amount, amountConfidence] of cases) {
          expect(parseReceiptOcrText(text)).withContext(text).toEqual(read(amount, amountConfidence));
        }
      });

      it('pairs a total or a change that prints no currency mark with the cash that stands between the two', () => {
        const cases: [text: string, amount: number][] = [
          ['Shop\nLatte 2 $8\nTotal 9\nTax $1\nCash $10\nChange $1', 9],
          ['店\n21/07 24\n라떼 (12) ₩60\n케이크 Qty 4 ₩20\n케이크 ₩8\n소계 ₩88\n결제금액 ₩88\n받은돈 ₩100\n거스름돈 12', 88],
          ['Shop\nMilk $17.76\nDate: 08/16/25 06:54 Amount Due: $19.18\nTax 8% $1.42\nCASH $20.00\nCHANGE DUE 0.82', 19.18],
          ['Shop\nBread 2 24,16 €\nTotal 24,16\nCash 50,00 €\nChange 25,84 €', 24.16],
        ];
        for (const [text, amount] of cases) {
          expect(parseReceiptOcrText(text))
            .withContext(text)
            .toEqual(jasmine.objectContaining({ amount, amountConfidence: 0.6, amountDemotion: 'tender' }));
        }
      });

      it('reads a bare number over a round total as the total where a later figure completes the sum, graded under the bar, the known gap', () => {
        expect(parseReceiptOcrText('Shop\nTable 12\nTotal $20.00\nTip $8.00')).toEqual(
          jasmine.objectContaining({ amount: 12, amountConfidence: 0.6, amountDemotion: 'tender' }),
        );
      });

      it('pairs a total and a change that both print no currency mark with the cash that stands between them', () => {
        const cases: [text: string, amount: number][] = [
          ['Shop\nTotal 12 $0.96\nCash $20.00\nChange 8', 12],
          ['Shop\nTotal 12\nCash $20.00\nChange 8', 12],
          ['Shop\nTotal 12.40\nCash $20.00\nChange 7.60', 12.4],
          ['Shop\nTotal 4\nCash $20.00\nChange 16', 4],
          ['店\n合計 538\nお預り ¥1,000\nお釣り 462', 538],
        ];
        for (const [text, amount] of cases) {
          expect(parseReceiptOcrText(text))
            .withContext(text)
            .toEqual(jasmine.objectContaining({ amount, amountConfidence: 0.6, amountDemotion: 'tender' }));
        }
        expect(parseReceiptOcrText('Shop\nTotal $20.00\nTable 12\nGuests 8')).toEqual(read(20, 0.8));
        expect(parseReceiptOcrText('Shop\nTable 12\nGuests 8\nTotal $20.00')).toEqual(read(20, 0.8));
        expect(parseReceiptOcrText('Shop\nTable 12\nTea $20.00\nTotal $20.00\nGuests 8')).toEqual(read(20, 0.8));
      });

      it('reads a bare number above a round total as the total where another below completes the sum, graded under the bar, the cost', () => {
        expect(parseReceiptOcrText('Shop\nTable 12\nTotal $20.00\nGuests 8')).toEqual(
          jasmine.objectContaining({ amount: 12, amountConfidence: 0.6, amountDemotion: 'tender' }),
        );
      });

      it('reads the total its sign is glued to, and the date printed after it on its line', () => {
        const cases: [text: string, amount: number, dated: number[], dateConfidence: number][] = [
          ['Shop\nTOTAL $12.50 01/15/2026', 12.5, [2026, 1, 15], 0.9],
          ['Shop\n$15.00 01/15/26', 15, [2026, 1, 15], 0.5],
        ];
        for (const [text, amount, dated, dateConfidence] of cases) {
          const result = parseReceiptOcrText(text);
          expect(result)
            .withContext(text)
            .toEqual(jasmine.objectContaining({ amount, amountConfidence: 0.8, dateConfidence }));
          expect([result.date.getFullYear(), result.date.getMonth() + 1, result.date.getDate()])
            .withContext(text)
            .toEqual(dated);
        }
      });

      it('reads the total at its own grade where its sign stands apart and a date is printed after it on its line', () => {
        const cases: [text: string, amount: number, dateConfidence: number][] = [
          ['Shop\nTOTAL $ 12.50 01/15/2026', 12.5, 0.9],
          ['Shop\nTOTAL USD 12.50 01/15/2026', 12.5, 0.9],
          ['Shop\n$ 15.00 01/15/26', 15, 0.5],
        ];
        for (const [text, amount, dateConfidence] of cases) {
          const result = parseReceiptOcrText(text);
          expect(result)
            .withContext(text)
            .toEqual(jasmine.objectContaining({ amount, amountConfidence: 0.8, dateConfidence }));
          expect(result.amountDemotion).withContext(text).toBeUndefined();
          expect([result.date.getFullYear(), result.date.getMonth() + 1, result.date.getDate()])
            .withContext(text)
            .toEqual([2026, 1, 15]);
        }
      });

      it('reads the figures of a time as neither money nor a count', () => {
        expect(parseReceiptOcrText('Shop\n14:32 Total $10.00')).toEqual(read(10, 0.8));
        expect(parseReceiptOcrText('REFUND\n14:32 TOTAL -$10.00')).toEqual(
          jasmine.objectContaining({
            amount: 10,
            amountConfidence: 0.8,
            direction: 'credit',
            directionConfidence: 0.5,
          }),
        );
        expect(parseReceiptOcrText('REFUND\n2026-09-28 14:32 TOTAL -$14.00')).toEqual(
          jasmine.objectContaining({
            amount: 14,
            amountConfidence: 0.8,
            direction: 'debit',
            directionConfidence: 0.3,
          }),
        );
      });

      it('reads the total a figure printed negative (a discount, coupon, gift card, deposit or points) leaves under a larger item or subtotal, graded under the bar', () => {
        const cases: [text: string, amount: number][] = [
          ['Shop\nItem 1 $3.00\nCoupon -$1.00\nTotal $2.00', 2],
          ['Shop\nItem $3.00\nCoupon -$1.00\nTotal $2.00', 2],
          ['Shop\nItem 1 $3.00\nDiscount ($1.00)\nTotal $2.00', 2],
          ['Shop\nItem 1 $25.00\nGift card -$10.00\nTotal $15.00', 15],
          ['Shop\nItem $7.49\nDeposit -$2.00\nTotal $5.49', 5.49],
          ['Shop\nItem $7.49\nPoints -$1.25\nTotal $6.24', 6.24],
          ['Laden\nBrot 3,49 €\nRabatt -0,50 €\nSumme 2,99 €', 2.99],
          ['Shop\nMilk $3.20\nBread $2.10\nSubtotal $5.30\nCoupon -$1.00\nTotal $4.30', 4.3],
          ['Shop\nMilk $3.20\nBread $2.10\nSubtotal $5.30\nCoupon -$1.00\nTotal $4.30\nCard $4.30', 4.3],
          ['店\n弁当 ¥598\nお茶 ¥151\n小計 ¥749\n値引 -¥100\n合計 ¥649', 649],
          ['店\n弁当 ¥598\nお茶 ¥151\n小計 ¥749\n値引 ▲¥100\n合計 ¥649', 649],
        ];
        for (const [text, amount] of cases) {
          expect(parseReceiptOcrText(text))
            .withContext(text)
            .toEqual(
              jasmine.objectContaining({
                amount,
                amountConfidence: 0.6,
                amountDemotion: 'discount',
                direction: 'debit',
                directionConfidence: 0,
              }),
            );
        }
      });

      it('adds one figure printed under the larger one back before the discount leaves the total: a tax, or a second item', () => {
        const cases: [text: string, amount: number][] = [
          ['Shop\nMilk $3.20\nBread $2.10\nSubtotal $5.30\nCoupon -$1.00\nTax $0.34\nTotal $4.64', 4.64],
          ['Shop\nMilk $4.80\nBread $1.10\nCoupon -$1.50\nTotal $4.40', 4.4],
        ];
        for (const [text, amount] of cases) {
          expect(parseReceiptOcrText(text))
            .withContext(text)
            .toEqual(jasmine.objectContaining({ amount, amountConfidence: 0.6, amountDemotion: 'discount' }));
        }
      });

      it('keeps a total no figure printed positive outweighs at the tier grade, discount or not', () => {
        const cases: [text: string, amount: number][] = [
          ['Shop\nMilk $3.20\nBread $2.10\nCoupon -$1.00\nTotal $4.30', 4.3],
          ['Shop\nMilk $3.20\nBread $2.10\nCoupon -$1.00\nSubtotal $4.30\nTotal $4.30', 4.3],
          ['Shop\nMilk $3.20\nBread $2.10\nSubtotal $5.30\nCoupon -$0.20\nTax $0.42\nTotal $5.52', 5.52],
        ];
        for (const [text, amount] of cases) {
          const result = parseReceiptOcrText(text);
          expect(result).withContext(text).toEqual(read(amount, 0.8));
          expect('amountDemotion' in result).withContext(text).toBeFalse();
        }
      });

      it('takes a figure printed negative for a discount only where it is printed after the larger figure', () => {
        expect(parseReceiptOcrText('REFUND\nTotal -$15.00\nCash $20.00\nChange $5.00')).toEqual(read(20, 0.8));
      });

      it('reads the item where the saving prints no mark of its own, the known gap', () => {
        expect(parseReceiptOcrText('Shop\nItem 1 $3.00\nYou saved $1.00\nTotal $2.00')).toEqual(read(3, 0.8));
      });

      it('adds the items printed above the larger one before the discount leaves the total, graded under the bar', () => {
        const cases: [text: string, amount: number][] = [
          ['Shop\nBread $1.10\nMilk $4.80\nCoupon -$1.50\nTotal $4.40', 4.4],
          ['Shop\nBread $1.10\nPen $0.50\nMilk $4.80\nCoupon ($2.40)\nTotal $4.00', 4],
          ['Shop\nBread $1.10\nMilk $4.80\nCoupon -$1.50\nTax $0.35\nTotal $4.75', 4.75],
          ['Shop\nBread $1.10\nMilk $4.80\nPen $0.50\nCoupon -$2.40\nTotal $4.00', 4],
        ];
        for (const [text, amount] of cases) {
          expect(parseReceiptOcrText(text))
            .withContext(text)
            .toEqual(jasmine.objectContaining({ amount, amountConfidence: 0.6, amountDemotion: 'discount' }));
        }
      });

      it('reads a saving larger than the total as the total, a refund where it is printed negative, the known gap', () => {
        for (const text of ['Shop\nTotal $4.50\nYou saved (-$5.00)', 'Shop\nTotal $4.50\nSavings -$5.00']) {
          expect(parseReceiptOcrText(text))
            .withContext(text)
            .toEqual(
              jasmine.objectContaining({ amount: 5, amountConfidence: 0.8, direction: 'credit', directionConfidence: 0.5 }),
            );
        }
        expect(parseReceiptOcrText('Shop\nTotal $4.50\nYou saved $5.00')).toEqual(
          jasmine.objectContaining({ amount: 5, amountConfidence: 0.8, direction: 'debit', directionConfidence: 0 }),
        );
      });

      it('reads the total a discount printed in spaced accounting parentheses leaves, under the bar', () => {
        expect(parseReceiptOcrText('Laden\nJacke 59,99 €\nRabatt (10,00 €)\nSumme 49,99 €')).toEqual(
          jasmine.objectContaining({
            amount: 49.99,
            amountConfidence: 0.6,
            amountDemotion: 'discount',
            direction: 'debit',
            directionConfidence: 0,
          }),
        );
        for (const text of [
          'Shop\nItem 139,90 €\nDiscount (69,95 €)\nTotal 69,95 €',
          'Shop\nItem $139.90\nDiscount ($69.95)\nTotal $69.95',
        ]) {
          expect(parseReceiptOcrText(text))
            .withContext(`${text}: a discount of the total's own value is its marked copy, so the type is asked`)
            .toEqual(
              jasmine.objectContaining({
                amount: 69.95,
                amountConfidence: 0.6,
                amountDemotion: 'discount',
                direction: 'debit',
                directionConfidence: 0.3,
              }),
            );
        }
      });

      it('reads the net under a total and a tax printed in spaced accounting parentheses, flagged, the cost', () => {
        const cases: [text: string, demotion: string][] = [
          ['Laden\nSumme 16,04 €\nMwSt (2,56 €)\nNetto 13,48 €', 'discount'],
          ['Laden\nSumme 16,04 €\nMwSt (2,56€)\nNetto 13,48 €', 'discount'],
          ['Laden\nSumme 16,04 €\nMwSt 19% (2,56 €)\nNetto 13,48 €', 'count'],
        ];
        for (const [text, amountDemotion] of cases) {
          expect(parseReceiptOcrText(text))
            .withContext(text)
            .toEqual(
              jasmine.objectContaining({
                amount: 13.48,
                amountConfidence: 0.6,
                amountDemotion,
                direction: 'debit',
                directionConfidence: 0,
              }),
            );
        }
        expect(parseReceiptOcrText('Shop\nTotal $ 10.80\nNet $ 10.00\nTax ($ 0.80)')).toEqual(
          jasmine.objectContaining({ amount: 10, amountConfidence: 0.6, amountDemotion: 'discount' }),
        );
      });

      it('reads a regular price in spaced accounting parentheses that outranks the total as a credit, the known gap', () => {
        const cases: [text: string, amount: number][] = [
          ['Laden\nSumme 12,50 €\nStatt (15,00 €)', 15],
          ['Shop\nTotal $59.99\nWas ($ 79.99)', 79.99],
          ['Shop\nTotal 12,50 €\nPoints (1.250 €)', 1250],
        ];
        for (const [text, amount] of cases) {
          expect(parseReceiptOcrText(text))
            .withContext(text)
            .toEqual(
              jasmine.objectContaining({ amount, amountConfidence: 0.8, direction: 'credit', directionConfidence: 0.5 }),
            );
        }
      });

      it('reads the largest part of a time with seconds as the amount on a receipt with no currency mark, the cost', () => {
        const cases: [text: string, amount: number][] = [
          ['Shop\n10:15:26\nTotal 5', 26],
          ['Shop\n10:15:05\nTea 2\nTotal 2', 15],
        ];
        for (const [text, amount] of cases) {
          expect(parseReceiptOcrText(text))
            .withContext(text)
            .toEqual(jasmine.objectContaining({ amount, amountConfidence: 0.3 }));
        }
      });

      it("asks a refund as a purchase where a part of the time with seconds on its total's line equals a whole-number total, the cost", () => {
        const cases: [text: string, amount: number][] = [
          ['REFUND\n09:14:05 TOTAL -$9.00', 9],
          ['REFUND\n10:14:26 TOTAL -$14.00', 14],
          ['REFUND\nTOTAL -$14.00 10:14:26', 14],
          ['REFUND\n10:14:26 TOTAL ($14.00)', 14],
        ];
        for (const [text, amount] of cases) {
          expect(parseReceiptOcrText(text))
            .withContext(text)
            .toEqual(
              jasmine.objectContaining({ amount, amountConfidence: 0.8, direction: 'debit', directionConfidence: 0.3 }),
            );
        }
        for (const text of ['REFUND\n10:15:26 TOTAL -$14.00', 'REFUND\n10:14:26\nTOTAL -$14.00']) {
          expect(parseReceiptOcrText(text))
            .withContext(`${text}: no part of the time on the total's line equals the total`)
            .toEqual(
              jasmine.objectContaining({ amount: 14, amountConfidence: 0.8, direction: 'credit', directionConfidence: 0.5 }),
            );
        }
      });

      it("asks a refund as a purchase, its amount flagged, where the time on its total's line is written with a space after each colon or with fullwidth colons, the cost", () => {
        for (const text of ['REFUND\n10: 15: 26 TOTAL -$14.00', 'REFUND\n10：15：26 TOTAL -$14.00']) {
          expect(parseReceiptOcrText(text))
            .withContext(text)
            .toEqual(
              jasmine.objectContaining({
                amount: 14,
                amountConfidence: 0.6,
                amountDemotion: 'count',
                direction: 'debit',
                directionConfidence: 0.3,
              }),
            );
        }
      });

      it('keeps no part of a time written with fullwidth colons out of the amount hunt, the known gap', () => {
        expect(parseReceiptOcrText('店\n10：15：26')).toEqual(jasmine.objectContaining({ amount: 26, amountConfidence: 0.3 }));
        const cases: [text: string, amount: number][] = [
          ['Shop\n10：15：26 Total $5.00', 5],
          ['店\n10：15：26 合計 ¥20', 20],
        ];
        for (const [text, amount] of cases) {
          expect(parseReceiptOcrText(text))
            .withContext(`${text}: a part larger than the total is read as a count that might have been it`)
            .toEqual(jasmine.objectContaining({ amount, amountConfidence: 0.6, amountDemotion: 'count' }));
        }
        const plain = parseReceiptOcrText('Shop\n10:15:26 Total $5.00');
        expect(plain).toEqual(jasmine.objectContaining({ amount: 5, amountConfidence: 0.8 }));
        expect(plain.amountDemotion).toBeUndefined();
      });
    });
  });

  describe('currency detection', () => {
    it('should detect JPY from the yen symbol', () => {
      expect(parseReceiptOcrText('Shop\n¥500').currency).toBe('JPY');
    });

    it('should detect EUR from the euro symbol', () => {
      expect(parseReceiptOcrText('Shop\n€10.00').currency).toBe('EUR');
    });

    it('should detect GBP from the pound symbol', () => {
      expect(parseReceiptOcrText('Shop\n£8.20').currency).toBe('GBP');
    });

    it('should detect USD from the dollar sign', () => {
      expect(parseReceiptOcrText('Shop\nTotal: $9.99').currency).toBe('USD');
    });

    it('should detect THB from a printed ISO code', () => {
      expect(parseReceiptOcrText('Shop\n120 THB').currency).toBe('THB');
    });

    it('should detect a currency that was never in the old lexicon', () => {
      expect(parseReceiptOcrText('스타벅스\n합계 ₩12,500').currency).toBe('KRW');
      expect(parseReceiptOcrText('ร้านกาแฟ\n฿250.00').currency).toBe('THB');
      expect(parseReceiptOcrText('Кофейня\nИТОГО 450,00 RUB').currency).toBe('RUB');
    });

    it('should not read a three-letter word as a currency code', () => {
      expect(parseReceiptOcrText('Cafe\n2 CUP COFFEE 4.00\nTOTAL 8.00').currency).toBe('');
    });

    it('should report no currency rather than inventing one', () => {
      const result = parseReceiptOcrText('Shop\n500 円');
      expect(result.currency).toBe('');
      expect(result.confidence).toBeLessThan(0.5);
    });
  });

  describe('date extraction', () => {
    it('should extract MM/DD/YYYY dates', () => {
      const result = parseReceiptOcrText('Shop\n01/15/2026\nTotal: $5');
      expect(result.date.getFullYear()).toBe(2026);
      expect(result.date.getMonth()).toBe(0);
      expect(result.date.getDate()).toBe(15);
    });

    it('should extract ISO-8601 dates', () => {
      const result = parseReceiptOcrText('Shop\n2026-01-15\nTotal: $5');
      expect(result.date.getFullYear()).toBe(2026);
      expect(result.date.getMonth()).toBe(0);
      expect(result.date.getDate()).toBe(15);
    });

    it('should extract dates written with CJK and Hangul markers', () => {
      const japanese = parseReceiptOcrText('セブンイレブン\n2026年1月15日\n合計 1,280円');
      expect(japanese.date.getMonth()).toBe(0);
      expect(japanese.date.getDate()).toBe(15);

      const korean = parseReceiptOcrText('스타벅스\n2026년 1월 15일\n합계 ₩12,500');
      expect(korean.date.getMonth()).toBe(0);
      expect(korean.date.getDate()).toBe(15);
    });

    it('should read the day first when the first number cannot be a month', () => {
      const result = parseReceiptOcrText('Shop\n25/12/2025\nTotal: $5');
      expect(result.date.getFullYear()).toBe(2025);
      expect(result.date.getMonth()).toBe(11);
      expect(result.date.getDate()).toBe(25);
    });

    it('should ignore a date in the future', () => {
      const result = parseReceiptOcrText('Shop\n2099-01-01\nTotal: $5');
      expect(result.date.getFullYear()).toBe(new Date().getFullYear());
    });

    it('should default to today when no date is present', () => {
      const before = new Date();
      const result = parseReceiptOcrText('Shop\nTotal: $5');
      const after = new Date();
      expect(result.date.getTime()).toBeGreaterThanOrEqual(before.getTime() - 1000);
      expect(result.date.getTime()).toBeLessThanOrEqual(after.getTime() + 1000);
    });

    it('should default to today for a date written out in words', () => {
      const result = parseReceiptOcrText('Shop\nJanuary 15, 2026\nTotal: $5');
      expect(result.date.getFullYear()).toBe(new Date().getFullYear());
      expect(result.confidence).toBeLessThan(0.7);
    });

    describe('beside a price', () => {
      const dated = (text: string) => {
        const { date } = parseReceiptOcrText(text);
        return [date.getFullYear(), date.getMonth() + 1, date.getDate()];
      };

      it('reads a priced line with its sign before the price as money, never as a date', () => {
        const cases: [text: string, amount: number][] = [
          ['Shop\nItem 1 $10.00', 10],
          ['Shop\nItem 1 $10.00\nItem 2 $5.00\nTotal $15.00', 15],
          ['Shop\nTickets 2 $5 $10', 10],
        ];
        for (const [text, amount] of cases) {
          expect(parseReceiptOcrText(text))
            .withContext(text)
            .toEqual(jasmine.objectContaining({ amount, amountConfidence: 0.8, dateConfidence: 0 }));
        }
      });

      it('reads a date from its own line, never through the price above it', () => {
        const cases: [text: string, amount: number][] = [
          ['Shop\nTotal $5.15\n01/15/2026', 5.15],
          ['Shop\nTotal $5.00\n01/15/2026', 5],
          ['Shop\nItem 1 $10.00\nTotal $10.00\n01/15/2026', 10],
        ];
        for (const [text, amount] of cases) {
          expect(parseReceiptOcrText(text))
            .withContext(text)
            .toEqual(jasmine.objectContaining({ amount, amountConfidence: 0.8, dateConfidence: 0.9 }));
          expect(dated(text)).withContext(text).toEqual([2026, 1, 15]);
        }
        expect(parseReceiptOcrText('Shop\n2026-10-20\nItem 1 $10.00')).toEqual(
          jasmine.objectContaining({ amount: 10, amountConfidence: 0.8, dateConfidence: 0.9 }),
        );
        expect(dated('Shop\n2026-10-20\nItem 1 $10.00')).toEqual([2026, 10, 20]);
        expect(parseReceiptOcrText('Shop\nRef 2025\n3.10\nTotal 3.10').dateConfidence).toBe(0);
        expect(parseReceiptOcrText('Shop\nTotal $5.15\n12:30')).toEqual(
          jasmine.objectContaining({ amount: 5.15, amountConfidence: 0.8, dateConfidence: 0 }),
        );
      });

      it('reads no date from a code beside a price, nor the code as the amount', () => {
        expect(parseReceiptOcrText('Shop\nSKU 2025 $1.10\nTotal $1.10')).toEqual(
          jasmine.objectContaining({ amount: 1.1, amountConfidence: 0.8, dateConfidence: 0 }),
        );
        expect(parseReceiptOcrText('Shop\nSKU 2025 $1.10')).toEqual(
          jasmine.objectContaining({
            amount: 1.1,
            amountConfidence: 0.6,
            amountDemotion: 'count',
            dateConfidence: 0,
          }),
        );
      });

      it('reads every count, code and price of a priced line as the money it is, and none of it as a date, where a sign leads the price or a line break parts them', () => {
        const wrong: string[] = [];
        const expectReading = (text: string, expected: Record<string, number | string>) => {
          const result = parseReceiptOcrText(text);
          const actual: Record<string, unknown> = { ...result, day: result.date.getDate() };
          const off = Object.keys(expected).filter(key => actual[key] !== expected[key]);
          if (off.length > 0) {
            wrong.push(`${JSON.stringify(text)} read ${off.map(key => `${key} ${actual[key]}`).join(', ')}`);
          }
        };
        for (let units = 1; units <= 12; units++) {
          for (const cents of ['00', '10', '12', '13', '26', '31']) {
            const price = `${units}.${cents}`;
            const amount = Number(price);
            const money = { amount, amountConfidence: 0.8, dateConfidence: 0 };
            for (const count of [1, 9, 12, 13, 24, 31]) {
              expectReading(`Shop\nItem ${count} $${price}\nTotal $${price}`, money);
              expectReading(`Shop\nItem ${count}\n$${price}\nTotal\n$${price}`, money);
              expectReading(
                `Shop\nItem ${count} -$${price}\nTotal -$${price}`,
                count === amount
                  ? { ...money, direction: 'debit', directionConfidence: 0.3 }
                  : { ...money, direction: 'credit', directionConfidence: 0.5 },
              );
            }
            for (const code of [1234, 2016, 2025]) {
              expectReading(`Shop\nSKU ${code} $${price}\nTotal $${price}`, money);
              expectReading(`Shop\nSKU ${code}\n${price}`, { ...money, amountConfidence: 0.5 });
            }
            expectReading(`Shop\nTotal $${price}\n01/15/2026`, {
              amount,
              amountConfidence: 0.8,
              dateConfidence: 0.9,
              day: 15,
            });
          }
        }
        expect(wrong).toEqual([]);
      });

      it('reads a priced line printed with no sign, or with its sign after the figure, as a date, flagged, the known gap', () => {
        const cases: [text: string, amount: number, amountConfidence: number, year: number][] = [
          ['Shop\nMilk 1 3.25', 0, 0, 2025],
          ['Bäckerei\nBrot 1 2,10 €', 0, 0, 2010],
          ['Shop\nMilk 1 3.25\nTotal 3.25', 3.25, 0.5, 2025],
          ['Laden\nBrot 1 2,10 €\nSumme 2,10 €', 2.1, 0.8, 2010],
        ];
        for (const [text, amount, amountConfidence, year] of cases) {
          expect(parseReceiptOcrText(text))
            .withContext(text)
            .toEqual(jasmine.objectContaining({ amount, amountConfidence, dateConfidence: 0.3 }));
          expect(dated(text)[0]).withContext(text).toBe(year);
        }
      });

      it('reads a two-digit year after one to three marks or spaces, as 26.10.180 does', () => {
        for (const text of [
          'Shop\n15.01.26',
          'Shop\n1/15/26',
          'Shop\n15-01-26',
          'Shop\n15.01. 26\nTotal 5.00',
          "Shop\n15/01/'26\nTotal $12.50",
          'Shop\n15.01 .26\nTotal $12.50',
          'Shop\n15 /01/26\nTotal $12.50',
          'Shop\n15/ 01/26\nTotal $12.50',
          'Shop\n15/01 /26\nTotal $12.50',
          'Shop\n15/01-26\nTotal $12.50',
          'Shop\n15.01/26\nTotal $12.50',
          'Shop\n15/01 26\nTotal $12.50',
        ]) {
          expect(parseReceiptOcrText(text).dateConfidence).withContext(text).toBe(0.5);
          expect(dated(text)).withContext(text).toEqual([2026, 1, 15]);
        }
        expect(parseReceiptOcrText('Shop\n15.01. 26\nTotal 5.00').amount).toBe(5);
        expect(parseReceiptOcrText('Shop\nDate: 15.01 .26 Total: $12.50')).toEqual(
          jasmine.objectContaining({ amount: 12.5, amountConfidence: 0.8 }),
        );
      });

      it('reads a date after a mark that joins no figure', () => {
        const text = 'Shop\nNo.15/01/26\nTotal $3.00';
        expect(parseReceiptOcrText(text)).toEqual(
          jasmine.objectContaining({ amount: 3, amountConfidence: 0.8, dateConfidence: 0.5 }),
        );
        expect(dated(text)).toEqual([2026, 1, 15]);
      });

      it('reads a four-digit year after whatever mark leads to it', () => {
        for (const text of ['Shop\n15/ 01/2026', 'Shop\n01/15.2026', 'Shop\n15/01/ 2026']) {
          expect(parseReceiptOcrText(text).dateConfidence).withContext(text).toBe(0.9);
          expect(dated(text)).withContext(text).toEqual([2026, 1, 15]);
        }
      });

      it('grades a four-digit number a space parts from a figure with two decimals as a doubtful date: a code and its price, or a year apart from its month and day', () => {
        const cases: [text: string, date: number[]][] = [
          ['Shop\nRef 2025 1.10\nTotal 1.10', [2025, 1, 10]],
          ['Shop\nRef 2025 1,10\nTotal 1,10', [2025, 1, 10]],
          ['店\n2026 1.15\n合計 ¥980', [2026, 1, 15]],
        ];
        for (const [text, date] of cases) {
          expect(parseReceiptOcrText(text).dateConfidence).withContext(text).toBe(0.3);
          expect(dated(text)).withContext(text).toEqual(date);
        }
        for (const text of ['Shop\n2026 01 15', 'Shop\n2026.1.15', 'Shop\n2026. 1.15', '店\n2026年1月15日']) {
          expect(parseReceiptOcrText(text).dateConfidence).withContext(text).toBe(0.9);
          expect(dated(text)).withContext(text).toEqual([2026, 1, 15]);
        }
      });

      it('reads the date printed whole elsewhere before a four-digit code and its price, graded as doubtful, and keeps both out of the amount hunt as before', () => {
        for (const text of [
          'Shop\nRef 2025 1.10\nTotal $1.10\n2026-01-15',
          'Shop\nRef 2025 1.10\nTotal $1.10\n01/15/2026',
          'Shop\n01/15/2026\nRef 2025 1.10\nTotal $1.10',
        ]) {
          expect(parseReceiptOcrText(text)).withContext(text).toEqual(
            jasmine.objectContaining({ amount: 1.1, amountConfidence: 0.8, dateConfidence: 0.3 }),
          );
          expect(dated(text)).withContext(text).toEqual([2026, 1, 15]);
        }
      });

      it("reads the other date where one with its year apart follows a word on its line, graded as doubtful, since the one that gives way may be the receipt's own", () => {
        const cases: [text: string, amount: number, date: number[]][] = [
          ['店\n日付 2026 1.15\n合計 ¥980\n会員登録 2019-04-13', 980, [2019, 4, 13]],
          ['Shop\nDate: 2025 12.20 14:32\nTotal $9.80\nReturn by 2026-01-20', 9.8, [2026, 1, 20]],
          ['Shop\nDate 2025 12.20\nTotal $9.80\nMember since 04/13/2019', 9.8, [2019, 4, 13]],
          ['Laden\nDatum 2026 1.15\nSumme 11,24 €\nEC-Karte (1234) 11,24 €', 11.24, [1234, 11, 24]],
        ];
        for (const [text, amount, date] of cases) {
          expect(parseReceiptOcrText(text))
            .withContext(text)
            .toEqual(jasmine.objectContaining({ amount, amountConfidence: 0.8, dateConfidence: 0.3 }));
          expect(dated(text)).withContext(text).toEqual(date);
        }
      });

      it('reads the first date printed whole, not a run of short numbers before it, where a four-digit code and its price give way', () => {
        const text = 'Shop\nRef 2025 1.10\nLot 5 3 24\n13.04.2019\nTotal $4.00';
        expect(dated(text)).toEqual([2019, 4, 13]);
      });

      it('keeps a date that opens its line with its year apart, graded as doubtful, where another date is printed after it or day first, and gives way to one printed year first above it', () => {
        for (const text of [
          '店\n2026 1.15\n合計 ¥980\n会員登録 13.04.2019',
          'Shop\n2026 1.15\nTotal $9.80\nMember since 2019-04-13',
          'Shop\nMember since 04/13/2019\n 2026 1.15\nTotal $9.80',
          'Shop\n2026 1.15\nTotal $9.80\nLot 13.01.20',
          'Shop\n2026 1.15\nTotal $9.80\nBest before 28.02.24',
        ]) {
          expect(parseReceiptOcrText(text).dateConfidence).withContext(text).toBe(0.3);
          expect(dated(text)).withContext(text).toEqual([2026, 1, 15]);
        }
        const code = 'Shop\nDate 2026-01-15\n2025 1.10\nTotal $1.10';
        expect(parseReceiptOcrText(code).dateConfidence).toBe(0.9);
        expect(dated(code)).toEqual([2026, 1, 15]);
      });

      it('reads a date written whole whose year OCR wrapped onto the next line', () => {
        const alone = 'Shop\n15/01/\n2026';
        expect(parseReceiptOcrText(alone).dateConfidence).toBe(0.9);
        expect(dated(alone)).toEqual([2026, 1, 15]);
        const cases: [text: string, amount: number, extra: Record<string, unknown>, date: number[]][] = [
          [
            'REFUND\n13.01.\n24\nItem -4.50\nTotal -4.50',
            4.5,
            { amountConfidence: 0.5, direction: 'credit', directionConfidence: 0.5, dateConfidence: 0.5 },
            [2024, 1, 13],
          ],
          [
            'Shop\nItem 4.50\nTotal 4.50 EUR 13.01.\n24',
            4.5,
            { amountConfidence: 0.8, direction: 'debit', directionConfidence: 0, dateConfidence: 0.5 },
            [2024, 1, 13],
          ],
          [
            'Shop\n13.01.\n2024 14:32 EUR\nItem $45.00\nTotal $45.00',
            45,
            { amountConfidence: 0.8, direction: 'debit', directionConfidence: 0, dateConfidence: 0.9 },
            [2024, 1, 13],
          ],
        ];
        for (const [text, amount, extra, date] of cases) {
          expect(parseReceiptOcrText(text))
            .withContext(text)
            .toEqual(jasmine.objectContaining({ amount, ...extra }));
          expect(dated(text)).withContext(text).toEqual(date);
        }
      });

      it('reads a wrapped date whose second mark went to the next line with the year', () => {
        const text = 'Shop\n15/01\n/2026\nTotal $5.00';
        expect(parseReceiptOcrText(text)).toEqual(
          jasmine.objectContaining({ amount: 5, amountConfidence: 0.8, dateConfidence: 0.9 }),
        );
        expect(dated(text)).toEqual([2026, 1, 15]);
      });

      it('reads no date across a line break where the next line starts a price, a negative figure or a bare year', () => {
        const cases: [text: string, amount: number][] = [
          ['Shop\nItem 13.01.\n24.50\nTotal 24.50', 24.5],
          ['Shop\nItem 12.01\n-24.00\nTotal -24.00', 24],
          ['REFUND\n28.09\n26\nItem\n-12.50\nTotal\n-12.50', 28.09],
        ];
        for (const [text, amount] of cases) {
          expect(parseReceiptOcrText(text))
            .withContext(text)
            .toEqual(jasmine.objectContaining({ amount, dateConfidence: 0 }));
        }
      });

      it('reads a date wherever one to three marks or spaces part three short numbers, the known gap', () => {
        expect(parseReceiptOcrText('Shop\nItem 2 5 10\nTotal 10').dateConfidence).toBe(0.3);
      });

      it('reads the date printed after a time with seconds', () => {
        const cases: [text: string, amount: number][] = [
          ['Shop\n10:15:26 01/15/2026\nTotal $5', 5],
          ['Shop\n1:15:26 PM 1/15/2026\nTotal $5', 5],
          ['Shop\nTime 10:15:26\nDate 15.01.2026\nTotal 5,00 €', 5],
          ['Harbour Supplies\n10:15:26 01/15/2026\nTotal: $12.50', 12.5],
        ];
        for (const [text, amount] of cases) {
          expect(parseReceiptOcrText(text))
            .withContext(text)
            .toEqual(jasmine.objectContaining({ amount, amountConfidence: 0.8, dateConfidence: 0.9 }));
          expect(dated(text)).withContext(text).toEqual([2026, 1, 15]);
        }
      });

      it('reads the date printed before a time of hours and minutes, and of seconds', () => {
        const cases: [text: string, date: number[]][] = [
          ['Shop\n01/15/2026 10:15\nTotal $5', [2026, 1, 15]],
          ['Shop\n01/15/2026 10:15:26\nTotal $5', [2026, 1, 15]],
          ['Shop\n15/01/2026 10:15\nTotal $5', [2026, 1, 15]],
          ['Shop\n30/10/2026 10:15:26\nTotal $5', [2026, 10, 30]],
          ['Shop\n15.01.2026 09:05\nTotal 5,00 €', [2026, 1, 15]],
        ];
        for (const [text, date] of cases) {
          expect(parseReceiptOcrText(text))
            .withContext(text)
            .toEqual(jasmine.objectContaining({ amount: 5, amountConfidence: 0.8, dateConfidence: 0.9 }));
          expect(dated(text)).withContext(text).toEqual(date);
        }
      });

      it('reads the date printed after a time written with fullwidth colons', () => {
        for (const text of ['店\n10：15：26 01/15/2026', '店\n10：15：26 2026/01/15']) {
          expect(parseReceiptOcrText(text).dateConfidence).withContext(text).toBe(0.9);
          expect(dated(text)).withContext(text).toEqual([2026, 1, 15]);
        }
      });

      it('reads no date out of a time printed alone', () => {
        for (const text of ['Shop\n10:15:26\nTotal $5', 'Shop\nTime 10:15:26\nTotal $5', '店\n10：15：26']) {
          expect(parseReceiptOcrText(text).dateConfidence).withContext(text).toBe(0);
        }
      });

      it('reads no date whose only marks are colons, the known gap', () => {
        for (const text of ['Shop\n2026:01:15\nTotal $5', 'Shop\n15:01:2026\nTotal $5']) {
          expect(parseReceiptOcrText(text))
            .withContext(text)
            .toEqual(jasmine.objectContaining({ amount: 5, amountConfidence: 0.8, dateConfidence: 0 }));
        }
      });

      it("starts no date inside a price's cents, nor at a price its sign is glued to", () => {
        const text = 'Shop\nTotal $145.01 01 01 24';
        expect(parseReceiptOcrText(text)).toEqual(
          jasmine.objectContaining({ amount: 145.01, amountConfidence: 0.8, dateConfidence: 0.3 }),
        );
        expect(dated(text)).toEqual([2024, 1, 1]);
        const glued = 'Shop\nTotal $38.01 01 01 24';
        expect(parseReceiptOcrText(glued)).toEqual(
          jasmine.objectContaining({ amount: 38.01, amountConfidence: 0.8, dateConfidence: 0.3 }),
        );
        expect(dated(glued)).toEqual([2024, 1, 1]);
        const spaced = 'Shop\nTotal $ 38.01 01 01 24';
        expect(parseReceiptOcrText(spaced)).toEqual(
          jasmine.objectContaining({ amount: 38.01, amountConfidence: 0.8, dateConfidence: 0.3 }),
        );
        expect(dated(spaced)).toEqual([2024, 1, 1]);
      });

      it('reads a price its sign is glued to as money, and the date printed after it as that date', () => {
        const cases: [text: string, amount: number, dated: number[]][] = [
          ['Shop\nItem 1 $10.00\nTotal $27.01 12/5/24', 27.01, [2024, 12, 5]],
          ['Shop\nItem $3\nTotal $3\nCard ****1234 $3 1/13/24', 3, [2024, 1, 13]],
        ];
        for (const [text, amount, date] of cases) {
          expect(parseReceiptOcrText(text))
            .withContext(text)
            .toEqual(jasmine.objectContaining({ amount, amountConfidence: 0.8 }));
          expect(dated(text)).withContext(text).toEqual(date);
        }
      });

      it('reads the date printed after a price whose sign follows it, on its line or the next', () => {
        const cases: [text: string, amount: number, date: number[], dateConfidence: number][] = [
          ['Shop\nTotal 5,00 € 15.01.26', 5, [2026, 1, 15], 0.5],
          ['Shop\nSumme 12,50 €\n15.01.2026', 12.5, [2026, 1, 15], 0.9],
          ['Shop\nTotal 5.00$ 01/15/2026', 5, [2026, 1, 15], 0.9],
        ];
        for (const [text, amount, date, dateConfidence] of cases) {
          expect(parseReceiptOcrText(text))
            .withContext(text)
            .toEqual(jasmine.objectContaining({ amount, amountConfidence: 0.8, dateConfidence }));
          expect(dated(text)).withContext(text).toEqual(date);
        }
      });

      it("reads the date written whole after a price a sign is spaced from, and the price", () => {
        const cases: [text: string, amount: number][] = [
          ['Shop\nItem 1 $10.00\nTotal $ 27.01 12/5/24', 27.01],
          ['Shop\nItem 1 $10.00\nTotal USD 27.01 12/5/24', 27.01],
          ['Shop\nTotal $ 5.15 01/15/26', 5.15],
          ['Shop\nItem $3\nTotal $3\nCard ****1234 $ 3 1/13/24', 3],
        ];
        for (const [text, amount] of cases) {
          expect(parseReceiptOcrText(text))
            .withContext(text)
            .toEqual(jasmine.objectContaining({ amount, amountConfidence: 0.8 }));
        }
        expect(parseReceiptOcrText('Shop\nItem 1 $10.00\nTotal $ 27.01 12/5/24\nCash $50.00\nChange $22.99')).toEqual(
          jasmine.objectContaining({ amount: 27.01, amountConfidence: 0.6, amountDemotion: 'tender' }),
        );
      });

      it('reads a price a run would cut as money, and no date', () => {
        expect(parseReceiptOcrText('Laden\nBrot 1 €2,10\nKaffee 2 x 5,10 10,20 €\nSumme 10,20 €')).toEqual(
          jasmine.objectContaining({ amount: 10.2, amountConfidence: 0.8, direction: 'debit', dateConfidence: 0 }),
        );
        expect(parseReceiptOcrText('Storno\nBrot 1 -€2,10\nKaffee 2 x 5,10 -10,20 €\nSumme -10,20 €')).toEqual(
          jasmine.objectContaining({
            amount: 10.2,
            amountConfidence: 0.8,
            direction: 'credit',
            directionConfidence: 0.5,
            dateConfidence: 0,
          }),
        );
      });

      it('reads the date after a price a sign is spaced from where neither is written whole', () => {
        for (const text of ['Shop\nTotal $ 27.01 01 13 25', 'Shop\nTotal 27,01 € 01 13 25']) {
          expect(parseReceiptOcrText(text))
            .withContext(text)
            .toEqual(jasmine.objectContaining({ amount: 27.01, amountConfidence: 0.8, dateConfidence: 0.5 }));
          expect(dated(text)).withContext(text).toEqual([2025, 1, 13]);
        }
      });

      it('reads a date written whole that a sign touches', () => {
        for (const text of ['Shop\n€ 15.01.26\nSumme €5,00', 'Shop\nTotal 5,00 € 15.01.26']) {
          expect(parseReceiptOcrText(text))
            .withContext(text)
            .toEqual(jasmine.objectContaining({ amount: 5, amountConfidence: 0.8, dateConfidence: 0.5 }));
          expect(dated(text)).withContext(text).toEqual([2026, 1, 15]);
        }
      });

      it('reads a run that holds a whole price before its sign, and no parenthesis, as a date, and loses that price, the known gap', () => {
        expect(parseReceiptOcrText('Shop\nItem 1 $10.00\nKaffee €2,10\nSumme 2 12,10 €')).toEqual(
          jasmine.objectContaining({ amount: 10, amountConfidence: 0.8, dateConfidence: 0.3 }),
        );
      });

      it("twins the direction off a payment line where the total's sign is glued to it, as 26.10.180 does", () => {
        const cases: string[] = [
          'REFUND\nItem 1 -$10.00\nTotal -$27.01 01/13/25\nVISA $27.01',
          'Shop\nItem 1 $10.00\nTotal $27.01 01/13/25\nCard -27.01 USD',
        ];
        for (const text of cases) {
          expect(parseReceiptOcrText(text))
            .withContext(text)
            .toEqual(
              jasmine.objectContaining({
                amount: 27.01,
                amountConfidence: 0.8,
                direction: 'debit',
                directionConfidence: 0.3,
                dateConfidence: 0.5,
              }),
            );
          expect(dated(text)).withContext(text).toEqual([2025, 1, 13]);
        }
      });

      it("twins the direction off a payment line where the total's sign is spaced from it", () => {
        const cases: string[] = [
          'REFUND\nItem 1 -$10.00\nTotal -$ 27.01 01/13/25\nVISA $27.01',
          'Shop\nItem 1 $10.00\nTotal $ 27.01 01/13/25\nCard -27.01 USD',
        ];
        for (const text of cases) {
          expect(parseReceiptOcrText(text))
            .withContext(text)
            .toEqual(
              jasmine.objectContaining({
                amount: 27.01,
                amountConfidence: 0.8,
                direction: 'debit',
                directionConfidence: 0.3,
                dateConfidence: 0.5,
              }),
            );
          expect(dated(text)).withContext(text).toEqual([2025, 1, 13]);
        }
      });

      it('reads a price after a count in parentheses as money and no date where every other figure is money printed after it that repeats it, or there is none', () => {
        for (const text of [
          'Shop\nSumme (2) 12,10 €',
          'Shop\nSumme (2) 12.10 USD\nCard 12.10 USD',
          '店\n合計（2）12.10 €',
          'Shop\nSumme (2) 12,10 €\nLot 45.12.99',
          'Shop\n14:32\nSumme (2) 12,10 €',
        ]) {
          expect(parseReceiptOcrText(text))
            .withContext(text)
            .toEqual(
              jasmine.objectContaining({ amount: 12.1, amountConfidence: 0.8, direction: 'debit', dateConfidence: 0 }),
            );
        }
        expect(parseReceiptOcrText('Shop\n(15) 01.2026\nTotal 12,10 €').dateConfidence).toBe(0.9);
      });

      it('leaves a price after a count in parentheses to the date where a plain whole number may be the total, one of its own value too', () => {
        expect(parseReceiptOcrText('Shop\nSumme (2) 12,00 €\nBetrag 12')).toEqual(
          jasmine.objectContaining({ amount: 12, amountConfidence: 0.3, dateConfidence: 0.3 }),
        );
      });

      it('reads an item over a total after a count in parentheses, and a date out of that total, where the items printed before it come to it, the known gap', () => {
        const cases: [text: string, amount: number, grade: number][] = [
          ['Shop\nItem 1 $10.00\nKaffee €2,10\nSumme (2) 12,10 €', 10, 0.8],
          ['Shop\nTea 4 €\nCake 8,10 €\nSumme (2) 12,10 €', 8.1, 0.8],
          ['Shop\nTea 4,00\nCake 8,10\nSumme (2) 12,10 €', 8.1, 0.5],
        ];
        for (const [text, amount, grade] of cases) {
          expect(parseReceiptOcrText(text))
            .withContext(text)
            .toEqual(jasmine.objectContaining({ amount, amountConfidence: grade, dateConfidence: 0.3 }));
        }
      });

      it('reads the total beside a price after a count in parentheses that is a balance, a regular price, what the total and a saving or a tip come to, an item over a total with no sign, or a total paid with cash of twice as much', () => {
        const cases: [text: string, amount: number, grade: number][] = [
          ['Laden\nTotal 5,00 €\nSaldo (3) 11,20 €', 5, 0.8],
          ['Laden\nSumme 10,00 €\nstatt (2) 12,10 €', 10, 0.8],
          ['Laden\nSumme 10,00 €\nSie sparen 2,10 €\nstatt (2) 12,10 €', 10, 0.8],
          ['Laden\nSumme 10,00 €\nTrinkgeld 2,10 €\nTisch (2) 12,10 €', 10, 0.8],
          ['Laden\nTee 6,00 €\nKuchen 5,00 €\nSumme 11,00 €\nSaldo (3) 11,20 €', 11, 0.8],
          ['Laden\nKaffee (2) 12,10 €\nRabatt 2,10\nSumme 10,00', 10, 0.5],
          ['Laden\nTotal 5\nSaldo (3) 11,20 €', 5, 0.3],
          ['Shop\nTea 10,00 €\nTotal (2) 10,00 €\nCash 20,00 €\nChange 10,00 €', 10, 0.6],
        ];
        for (const [text, amount, grade] of cases) {
          expect(parseReceiptOcrText(text))
            .withContext(text)
            .toEqual(jasmine.objectContaining({ amount, amountConfidence: grade, direction: 'debit' }));
        }
      });

      it('reads the total under a round cash and its change where the total is printed again after them, a tax rate or a count in parentheses before it', () => {
        const cases: [text: string, amount: number][] = [
          ['Laden\nSumme 10,00 €\nBar 50,00 €\nRückgeld 40,00 €\nBrutto (7%) 10,00 €', 10],
          ['Laden\nSumme 5,00 €\nBar 20,00 €\nRückgeld 15,00 €\nUmsatz (7%) 5,00 €', 5],
          ['Laden\nSumme 5,00 €\nBar 20,00 €\nRückgeld 15,00 €\nArtikel (2) 5,00 €', 5],
        ];
        for (const [text, amount] of cases) {
          expect(parseReceiptOcrText(text))
            .withContext(text)
            .toEqual(
              jasmine.objectContaining({ amount, amountConfidence: 0.6, amountDemotion: 'tender', dateConfidence: 0.3 }),
            );
        }
      });

      it('reads the total off another copy, a lone item among them, and a doubtful date out of the copy after a count in parentheses', () => {
        for (const text of [
          'Shop\nTea 4,00 €\nCake 8,10 €\nSumme 12,10 €\nKarte (1) 12,10 €',
          'Shop\nTea 4,00 €\nCake 8,10 €\nSumme (2) 12,10 €\nKarte 12,10 €',
          'Shop\nTea 12,10 €\nSumme (1) 12,10 €',
          'Shop\nTea 4,00 €\nCake 8,10 €\nSumme 12,10 €\nBrutto (7%) 12,10 €',
        ]) {
          expect(parseReceiptOcrText(text))
            .withContext(text)
            .toEqual(jasmine.objectContaining({ amount: 12.1, amountConfidence: 0.8, dateConfidence: 0.3 }));
        }
      });

      it('leaves the price of an item after a count in parentheses to the date, flagged, where a saving with no mark and the total follow it', () => {
        expect(parseReceiptOcrText('Shop\nKaffee (2) 12,10 €\nYou saved 2,10 €\nTotal 10,00 €')).toEqual(
          jasmine.objectContaining({ amount: 10, amountConfidence: 0.8, dateConfidence: 0.3 }),
        );
      });

      it('reads the tax, and a date out of the total, where a tax follows a total after a count in parentheses, the known gap', () => {
        expect(parseReceiptOcrText('Shop\nSumme (2) 12,10 €\nMwSt 1,93 €')).toEqual(
          jasmine.objectContaining({ amount: 1.93, amountConfidence: 0.8, dateConfidence: 0.3 }),
        );
      });

      it('reads a day-first date printed right after a whole-number price its sign is glued to', () => {
        const cases: [text: string, amount: number, extra: Record<string, unknown>, date: number[]][] = [
          ['Laden\nMilch 2 €13 24.07.24\nSumme €26,00', 26, { dateConfidence: 0.5 }, [2024, 7, 24]],
          [
            'REFUND\nItem 2 -$15 24.07.23\nTotal -$30',
            30,
            { direction: 'credit', directionConfidence: 0.5, dateConfidence: 0.5 },
            [2023, 7, 24],
          ],
        ];
        for (const [text, amount, extra, date] of cases) {
          expect(parseReceiptOcrText(text))
            .withContext(text)
            .toEqual(jasmine.objectContaining({ amount, amountConfidence: 0.8, ...extra }));
          expect(dated(text)).withContext(text).toEqual(date);
        }
      });

      it('reads a day-first date printed right after a whole-number price a sign is spaced from', () => {
        const cases: [text: string, amount: number, extra: Record<string, unknown>, date: number[]][] = [
          ['Laden\nMilch 2 € 13 24.07.24\nSumme €26,00', 26, { dateConfidence: 0.5 }, [2024, 7, 24]],
          [
            'REFUND\nItem 2 -$ 15 24.07.23\nTotal -$30',
            30,
            { direction: 'credit', directionConfidence: 0.5, dateConfidence: 0.5 },
            [2023, 7, 24],
          ],
        ];
        for (const [text, amount, extra, date] of cases) {
          expect(parseReceiptOcrText(text))
            .withContext(text)
            .toEqual(jasmine.objectContaining({ amount, amountConfidence: 0.8, ...extra }));
          expect(dated(text)).withContext(text).toEqual(date);
        }
      });

      it('reads the date written whole where a figure before it makes a run of its own', () => {
        const text = 'Shop\n8円 27-07-2025\nTotal 8円';
        expect(parseReceiptOcrText(text).dateConfidence).toBe(0.9);
        expect(dated(text)).toEqual([2025, 7, 27]);
      });

      it('keeps a run of spaced numbers as the date where no whole date starts inside it', () => {
        const text = 'Shop\nTotal $38.01 01 01 24';
        expect(parseReceiptOcrText(text)).toEqual(
          jasmine.objectContaining({ amount: 38.01, amountConfidence: 0.8, dateConfidence: 0.3 }),
        );
        expect(dated(text)).toEqual([2024, 1, 1]);
      });

      it('reads a date written whole that a number is glued to by another mark, and takes the number with it', () => {
        const cases: [text: string, dateConfidence: number][] = [
          ['Storno\nBon 4711.13/01/25\nBrot -2,50\nSumme -12,50', 0.5],
          ['Storno\nBon 4711,13.01.2025\nBrot -2,50\nSumme -12,50', 0.9],
        ];
        for (const [text, dateConfidence] of cases) {
          expect(parseReceiptOcrText(text))
            .withContext(text)
            .toEqual(
              jasmine.objectContaining({
                amount: 12.5,
                amountConfidence: 0.5,
                direction: 'credit',
                directionConfidence: 0.5,
                dateConfidence,
              }),
            );
          expect(dated(text)).withContext(text).toEqual([2025, 1, 13]);
        }
      });

      it('starts no date after a joining mark where the same mark carries on, or a price would be cut', () => {
        expect(parseReceiptOcrText('Shop\nTotal 1.234,56 €')).toEqual(
          jasmine.objectContaining({ amount: 1234.56, amountConfidence: 0.8, dateConfidence: 0 }),
        );
        expect(parseReceiptOcrText('Shop\nTotal $12.50.01/15/26').dateConfidence).toBe(0);
      });

      it('reads no figure of money out of a second date the receipt writes whole', () => {
        const dated = parseReceiptOcrText('Shop\n2026-09-28\nTotal $5.15 01/15/26');
        expect(dated).toEqual(jasmine.objectContaining({ amount: 5.15, amountConfidence: 0.8, dateConfidence: 0.9 }));
        expect(dated.amountDemotion).toBeUndefined();
        expect(parseReceiptOcrText('REFUND\nLatte 4 -40원 08/01/26\nTotal -160원\n01/28/2026')).toEqual(
          jasmine.objectContaining({ amount: 160, direction: 'credit', directionConfidence: 0.5 }),
        );
      });

      it('reads no date glued after a currency sign, and reads a day-first one as one figure of money, the known gap', () => {
        expect(parseReceiptOcrText('Shop\n€15.01.26\nSumme €5,00')).toEqual(
          jasmine.objectContaining({ amount: 1501.26, amountConfidence: 0.8, dateConfidence: 0 }),
        );
        expect(parseReceiptOcrText('Shop\nDate:$01/15/2026 Total $5.00')).toEqual(
          jasmine.objectContaining({
            amount: 5,
            amountConfidence: 0.6,
            amountDemotion: 'count',
            dateConfidence: 0,
          }),
        );
      });

      describe('on 30 October 2026', () => {
        beforeEach(() => {
          jasmine.clock().install();
          jasmine.clock().mockDate(new Date(2026, 9, 30));
        });

        afterEach(() => {
          jasmine.clock().uninstall();
        });

        it('reads a two-digit-year date printed year first where day first it would lie ahead', () => {
          const purchase = 'Market 7\n23.01.27 JPY\nお茶 ¥150\n弁当 ¥480\n合計 ¥630';
          expect(parseReceiptOcrText(purchase)).toEqual(
            jasmine.objectContaining({ amount: 630, amountConfidence: 0.8, dateConfidence: 0.3 }),
          );
          expect(dated(purchase)).toEqual([2023, 1, 27]);
          const refund = 'Market 7\n23.01.27\nREFUND\nItem -12.50\nTotal -12.50';
          expect(parseReceiptOcrText(refund)).toEqual(
            jasmine.objectContaining({
              amount: 12.5,
              amountConfidence: 0.5,
              direction: 'credit',
              directionConfidence: 0.5,
              dateConfidence: 0.3,
            }),
          );
          expect(dated(refund)).toEqual([2023, 1, 27]);
        });

        it("reads this month's date printed year first, and an older one day first as it always did", () => {
          const today = 'Market\n26.10.30 JPY\nお茶 ¥150\n弁当 ¥480\n合計 ¥630';
          expect(parseReceiptOcrText(today)).toEqual(
            jasmine.objectContaining({ amount: 630, amountConfidence: 0.8, dateConfidence: 0.3 }),
          );
          expect(dated(today)).toEqual([2026, 10, 30]);
          const older = 'Market\n26.10.15 JPY\nお茶 ¥150\n弁当 ¥480\n合計 ¥630';
          expect(parseReceiptOcrText(older)).toEqual(
            jasmine.objectContaining({ amount: 630, amountConfidence: 0.8, dateConfidence: 0.5 }),
          );
          expect(dated(older)).toEqual([2015, 10, 26]);
        });

        it('reads a date that lies ahead in one order of day and month in the other', () => {
          for (const text of ['Shop\n11/08/26\nTotal $5.00', 'Shop\n08/11/26\nTotal $5.00']) {
            expect(parseReceiptOcrText(text))
              .withContext(text)
              .toEqual(jasmine.objectContaining({ amount: 5, amountConfidence: 0.8, dateConfidence: 0.3 }));
            expect(dated(text)).withContext(text).toEqual([2026, 8, 11]);
          }
        });

        it('reads no date where every reading lies ahead, nor a year first where the first group could be a month', () => {
          for (const text of ['Shop\n11/12/26\nTotal $5.00', 'Shop\n12.11.27\nTotal $5.00']) {
            expect(parseReceiptOcrText(text).dateConfidence).withContext(text).toBe(0);
          }
        });
      });

      it('reads a total that prints no currency mark where a marked figure and one more add up to it', () => {
        const cases: [text: string, amount: number][] = [
          ['Shop\nEggs $10.86\nTax $0.87\nTotal 11.73', 11.73],
          ['Shop\nEggs $10.86\nSubtotal $10.86\nTotal 11.73\nTax $0.87', 11.73],
          ['Shop\nTotal 11.73\nSubtotal $10.86\nTax $0.87', 11.73],
          ['Market 7\nCrisps 87.78 6\nScone Qty 3 £13.20\nTotal 100.98', 100.98],
        ];
        for (const [text, amount] of cases) {
          expect(parseReceiptOcrText(text))
            .withContext(text)
            .toEqual(jasmine.objectContaining({ amount, amountConfidence: 0.6, amountDemotion: 'unmarked' }));
        }
      });

      it('keeps the marked figure, under the bar, where nothing adds up to a larger one printed with no mark', () => {
        const cases: [text: string, amount: number, direction: 'credit' | 'debit'][] = [
          ['Shop\nTea $2.00\nBagel $4.50 x2\n1/13/24 Total 45.00', 4.5, 'debit'],
          ['Shop\nTea $2.00\nBagel $4.50 x2\nTotal 45.00', 4.5, 'debit'],
          ['REFUND\nTea -$2.00\nBagel -$4.50 x2\n1/13/24 Total -45.00', 4.5, 'credit'],
          ['Laden\nBrot 1 €2,10\nKaffee 2 x 5,10 10,20\nSumme 10,20', 2.1, 'debit'],
        ];
        for (const [text, amount, direction] of cases) {
          expect(parseReceiptOcrText(text))
            .withContext(text)
            .toEqual(
              jasmine.objectContaining({ amount, amountConfidence: 0.6, amountDemotion: 'unmarked', direction }),
            );
        }
      });

      it('reads a total printed bare under a tip rate, flagged by the rate before the missing mark', () => {
        expect(parseReceiptOcrText('Diner\nFood $12.00\nTip 18% $2.16\nTotal 14.16')).toEqual(
          jasmine.objectContaining({ amount: 14.16, amountConfidence: 0.6, amountDemotion: 'count' }),
        );
      });

      it('keeps a total the receipt marks at its own grade where nothing larger is printed without a mark', () => {
        const cases: [text: string, amount: number][] = [
          ['Shop\nEggs $10.86\nTax $0.87\nTotal $11.73', 11.73],
          ['Shop\nTotal $12.50\nPoints (1,847.00)', 12.5],
          ['Shop\nTotal $5.00\nLot 13.01.31', 5],
          ['Shop\nTotal $49.03\nCash 50.00\nChange $0.97', 49.03],
        ];
        for (const [text, amount] of cases) {
          const result = parseReceiptOcrText(text);
          expect(result).withContext(text).toEqual(jasmine.objectContaining({ amount, amountConfidence: 0.8 }));
          expect(result.amountDemotion).withContext(text).toBeUndefined();
        }
      });

      it('asks about a right total over a larger balance printed with no mark, the cost of the rule', () => {
        expect(parseReceiptOcrText('Shop\nTotal $12.50\nPoints balance 1,847')).toEqual(
          jasmine.objectContaining({ amount: 12.5, amountConfidence: 0.6, amountDemotion: 'unmarked' }),
        );
        expect(parseReceiptOcrText('Shop\nBento $77.57\nMilk $89.96\nTotal $167.53\nCard balance 245.10')).toEqual(
          jasmine.objectContaining({ amount: 245.1, amountConfidence: 0.6, amountDemotion: 'unmarked' }),
        );
      });

      it('moves no reading to an unmarked figure on a receipt that prints the pick negative', () => {
        expect(parseReceiptOcrText('REFUND\nEggs -$10.86\nTax -$0.87\nTotal -11.73')).toEqual(
          jasmine.objectContaining({ amount: 10.86, amountConfidence: 0.6, amountDemotion: 'unmarked' }),
        );
      });

      it('reads a total printed as a bare whole number over its tax as the tax, the known gap', () => {
        expect(parseReceiptOcrText('店\n合計 3点 980\n内税 ¥72')).toEqual(
          jasmine.objectContaining({ amount: 72, amountConfidence: 0.8 }),
        );
      });

      it('reads a bare number after a tax in labelled parentheses as no money where the receipt prints money elsewhere, flagged', () => {
        const cases: [text: string, amount: number][] = [
          ['Shop\nSumme 184,73 EUR\n(IVA 5% €9,24) Points 1847', 184.73],
          ['Shop\nTotal $12.50\n(incl. tax $0.93) No. 40211', 12.5],
        ];
        for (const [text, amount] of cases) {
          expect(parseReceiptOcrText(text))
            .withContext(text)
            .toEqual(jasmine.objectContaining({ amount, amountConfidence: 0.6, amountDemotion: 'count' }));
        }
      });

      it('keeps a bare total after its tax in labelled parentheses where the figures above come to it, or no other money is printed', () => {
        for (const text of [
          'Shop\nTotal (incl. tax $3.68) 46',
          'Shop\nTea $23.00\nBread $23.00\nTotal (incl. tax $3.68) 46',
          'Shop\nTea $23.00\nBread $20.00\nTotal (+ tax $3.00) 46',
          'Shop\nTea $23.00\nBread $20.00\nSubtotal $43.00\nTotal (+ tax $3.00) 46',
        ]) {
          expect(parseReceiptOcrText(text))
            .withContext(text)
            .toEqual(jasmine.objectContaining({ amount: 46, amountConfidence: 0.8 }));
        }
        expect(parseReceiptOcrText('Shop\nTea $23.00\nTotal (incl. tax $3.68) 46')).toEqual(
          jasmine.objectContaining({ amount: 23, amountConfidence: 0.6, amountDemotion: 'count' }),
        );
      });

      it('keeps such a bare number the total where a line above or below prints it again as money, whatever its mark', () => {
        for (const text of [
          '店\n緑茶 ¥585\n(内税 ¥14) 合計 275\n割引 -¥310\nカード -¥275',
          '店\n緑茶 ¥176\n送料 ¥13\n割引 -¥47\n合計 (¥129)\n(内税 ¥6) 計 129',
        ]) {
          expect(parseReceiptOcrText(text))
            .withContext(text)
            .toEqual(jasmine.objectContaining({ amountConfidence: 0.6, amountDemotion: 'discount', directionConfidence: 0.3 }));
        }
        expect(parseReceiptOcrText('返品\n緑茶 ¥1,321\n弁当 ¥813\n合計 (2,134)\n(内税 ¥107) 計 2134')).toEqual(
          jasmine.objectContaining({ amount: 2134, amountConfidence: 0.8, direction: 'debit', directionConfidence: 0.3 }),
        );
        expect(parseReceiptOcrText('返品\n緑茶 ¥1,321\n合計 (2,134)\n(内税 ¥107) 計 2134')).toEqual(
          jasmine.objectContaining({ amount: 2134, amountConfidence: 0.8, direction: 'debit', directionConfidence: 0.3 }),
        );
      });

      it('takes a coupon off the figures above that such a bare number is held against', () => {
        const above = 'Shop\nTea $20.00\nCake $31.00\nCoupon -$9.00';
        expect(parseReceiptOcrText(`${above}\nTotal (incl. tax $3.11) 42`)).toEqual(
          jasmine.objectContaining({ amount: 42, amountConfidence: 0.8 }),
        );
        expect(parseReceiptOcrText(`${above}\n(incl. tax $3.11) Points 60`)).toEqual(
          jasmine.objectContaining({ amount: 31, amountConfidence: 0.6, amountDemotion: 'count' }),
        );
      });

      it('reads a bare total whose line prints no money but a labelled aside before it as what the cash was change for, or flags what is read past it', () => {
        expect(parseReceiptOcrText('Shop\nCash $50.00\n(IVA $3.68) Total 46\nChange $4.00')).toEqual(
          jasmine.objectContaining({ amount: 46, amountConfidence: 0.6, amountDemotion: 'tender' }),
        );
        expect(parseReceiptOcrText('Shop\nTea $20.00\nTea $20.00\nTotal (IVA $3.68) 46')).toEqual(
          jasmine.objectContaining({ amount: 20, amountConfidence: 0.6, amountDemotion: 'count' }),
        );
      });
    });
  });

  describe('confidence', () => {
    it('should report zero when nothing was recognized', () => {
      expect(parseReceiptOcrText('Shop\nThanks for visiting').confidence).toBe(0);
    });

    it('should score a receipt it fully read above one it only guessed at', () => {
      const read = parseReceiptOcrText('Shop\n2026-01-15\nTotal ¥1,200');
      const guessed = parseReceiptOcrText('Shop\n1200');

      expect(read.confidence).toBeGreaterThan(0.7);
      expect(guessed.confidence).toBeLessThan(read.confidence);
    });

    it('should score an amount the receipt marked as money above a bare number', () => {
      const marked = parseReceiptOcrText('Shop\n$1,200');
      const bare = parseReceiptOcrText('Shop\n1200');

      expect(marked.confidence).toBeGreaterThan(bare.confidence);
    });

    it('should report the amount tier as amountConfidence', () => {
      expect(parseReceiptOcrText('Shop\n$1,200').amountConfidence).toBe(0.8);
    });

    it('exports the date confidence the reader computed', () => {
      expect(parseReceiptOcrText('Shop\n2026-01-15\nTotal: $5').dateConfidence).toBe(0.9);

      expect(parseReceiptOcrText('Shop\n03/04/2026\nTotal: $5').dateConfidence).toBe(0.54);

      expect(parseReceiptOcrText('Shop\n2099-01-01\nTotal: $5').dateConfidence).toBe(0);
    });
  });

  describe('cash-tendered demotion', () => {
    it('should answer the printed total when the largest figure is the cash tendered', () => {
      const r = parseReceiptOcrText('Shop\nTotal $481\nCash $500\nChange $19');
      expect(r.amount).toBe(481);
    });

    it('should reduce confidence when it demotes, so the review flag fires', () => {
      const r = parseReceiptOcrText('Shop\nTotal $481\nCash $500\nChange $19');
      expect(r.amountConfidence).toBe(0.6);
    });

    it('should keep the largest figure when it is not round like tendered cash', () => {
      const r = parseReceiptOcrText('Shop\n$100\n$8\n$108');
      expect(r.amount).toBe(108);
      expect(r.amountConfidence).toBe(0.8);
    });

    it('should keep a round total when the smaller candidate pair member is round too', () => {
      const r = parseReceiptOcrText('Shop\n$100\n$5\n$105');
      expect(r.amount).toBe(105);
      expect(r.amountConfidence).toBe(0.8);
    });

    it('should demote a decimal pair that sums to a round note', () => {
      const r = parseReceiptOcrText('Shop\n$43.10\n$6.90\n$50.00');
      expect(r.amount).toBe(43.1);
      expect(r.amountConfidence).toBe(0.6);
    });

    it('should keep largest-wins when no pair explains the largest figure', () => {
      const r = parseReceiptOcrText('Shop\n$12.00\n$30.00\n$50.00');
      expect(r.amount).toBe(50);
    });

    it('should keep the documented ambiguous case largest-wins', () => {
      const r = parseReceiptOcrText('Shop\n$450\n$50\n$500');
      expect(r.amount).toBe(500);
      expect(r.amountConfidence).toBe(0.8);
    });

    it('reads cash over a round total as cash where the total is printed before it and the change after', () => {
      const cases: [string, number][] = [
        ['Shop\nTotal $15.00\nCash $20.00\nChange $5.00', 15],
        ['Laden\nSumme 5,00 €\nBar 10,00 €\nRückgeld 5,00 €', 5],
        ['店\n弁当 ¥980\n合計 ¥980\nお預り ¥1,000\nお釣り ¥20', 980],
        ['店\nコーヒー 2 ¥360\n合計 2点 ¥360\nお預り ¥1,000\nお釣り ¥640', 360],
        ['Shop\nItem 1 $3.00\nCoupon -$1.00\nTotal $2.00\nCash $5.00\nChange $3.00', 2],
      ];
      for (const [text, amount] of cases) {
        expect(parseReceiptOcrText(text))
          .withContext(text)
          .toEqual(jasmine.objectContaining({ amount, amountConfidence: 0.6, amountDemotion: 'tender' }));
      }
    });

    it('reads the total, not the larger change, where the change of a tendered note outweighs it', () => {
      const cases: [string, number][] = [
        ['Shop\nTotal 319 Tax $25.52\nCash $1000.00\nChange $681.00', 319],
        ['Shop\nItem $8.00\nSubtotal $8.00\nTax $1.00 Total 9\nCash $20.00\nChange $11.00', 9],
        ['Shop\nTotal $4.00\nCash $20.00\nChange $16.00', 4],
      ];
      for (const [text, amount] of cases) {
        expect(parseReceiptOcrText(text))
          .withContext(text)
          .toEqual(jasmine.objectContaining({ amount, amountConfidence: 0.6, amountDemotion: 'tender' }));
      }
    });

    it('keeps a round total whose round parts are printed together, before it or after it', () => {
      const cases: [string, number][] = [
        ['Shop\nSubtotal $15.00\nTax $5.00\nTotal $20.00', 20],
        ['店\n合計 ¥500\n小計 ¥450\n消費税 ¥50', 500],
        ['店\n合計 ¥500\n消費税 ¥50\n小計 ¥450', 500],
      ];
      for (const [text, amount] of cases) {
        const r = parseReceiptOcrText(text);
        expect(r).withContext(text).toEqual(jasmine.objectContaining({ amount, amountConfidence: 0.8 }));
        expect('amountDemotion' in r).withContext(text).toBeFalse();
      }
    });

    it('reads the cash where an item equals the change, or the cash is printed above the total, the known gap', () => {
      const cases = [
        'Shop\nItem $10.00\nItem $5.00\nTotal $15.00\nCash $20.00\nChange $5.00',
        'Shop\nCash $20.00\nTotal $15.00\nChange $5.00',
      ];
      for (const text of cases) {
        expect(parseReceiptOcrText(text))
          .withContext(text)
          .toEqual(jasmine.objectContaining({ amount: 20, amountConfidence: 0.8 }));
      }
    });

    it("does not read a refund's cash and change apart on where they are printed", () => {
      expect(parseReceiptOcrText('REFUND\nTotal -$15.00\nCash $20.00\nChange $5.00')).toEqual(
        jasmine.objectContaining({ amount: 20, amountConfidence: 0.8 }),
      );
    });

    it('should keep a duplicated printed figure as a pair candidate', () => {
      const r = parseReceiptOcrText('Shop\nSubtotal $481\nTotal $481\nCash $500\nChange $19');
      expect(r.amount).toBe(481);
      expect(r.amountConfidence).toBe(0.6);
    });

    it('says it demoted the reading as cash tendered, and nothing where nothing demoted it', () => {
      expect(parseReceiptOcrText('Shop\nTotal $481\nCash $500\nChange $19')).toEqual(
        jasmine.objectContaining({ amountConfidence: 0.6, amountDemotion: 'tender' }),
      );
      expect('amountDemotion' in parseReceiptOcrText('Shop\n$100\n$8\n$108')).toBeFalse();
    });

    it('reads the bare total after a tax in parentheses where the cash it was paid with is printed twice and the change bare, flagged', () => {
      const cases: [text: string, amount: number][] = [
        ['Shop\nTotal (Tax $3.68) 46\nPaid $50.00\nCash $50.00\nChange 4', 46],
        ['Bar\nTotal (IVA 1,00 €) 11\nEfectivo 20,00 €\nEfectivo 20,00 €\nCambio 9', 11],
      ];
      for (const [text, amount] of cases) {
        expect(parseReceiptOcrText(text))
          .withContext(text)
          .toEqual(jasmine.objectContaining({ amount, amountConfidence: 0.6, amountDemotion: 'tender', direction: 'debit' }));
      }
    });

    it('reads the cash, flagged, and asks nothing about the type, where a refund prints its bare total after a tax in parentheses over cash printed twice and under a subtotal in a print a purchase shares, the known gap', () => {
      const cases: [text: string, amount: number][] = [
        ['REFUND\nTea $54.00\nSubtotal ( $54.00 )\nPoints $27.00\nTotal (VAT $2.16) -27\nPaid $30.00\nCash $30.00\nChange 3', 30],
        ['REFUND\nTea ฿26.00\nSubtotal ( ฿26.00 )\nCoupon -฿13.00\nTax ฿1.04\nTotal (VAT ฿1.04) 13\nPaid ฿15.00\nCash ฿15.00\nChange 2.00', 15],
      ];
      for (const [text, amount] of cases) {
        expect(parseReceiptOcrText(text))
          .withContext(text)
          .toEqual(
            jasmine.objectContaining({ amount, amountConfidence: 0.6, amountDemotion: 'discount', direction: 'debit', directionConfidence: 0 }),
          );
      }
    });

    it('reads the bare total after a tax in parentheses that a discount leaves of an item, a subtotal, or an item in a print a refund shares, flagged', () => {
      for (const text of [
        'Shop\nTea $53.00\nSubtotal $53.00\nCoupon -$7.00\nTotal (Tax $3.68) 46',
        'Shop\nTea $20.00\nCake $33.00\nSubtotal $53.00\nCoupon -$7.00\nTotal (Tax $3.68) 46',
        'Shop\nTea ( $53.00 )\nCoupon -$7.00\nTotal (Tax $3.68) 46',
        'ร้าน\nกาแฟ-฿53.00\nส่วนลด -฿7.00\nรวม (ภาษี ฿3.68) 46',
      ]) {
        expect(parseReceiptOcrText(text))
          .withContext(text)
          .toEqual(jasmine.objectContaining({ amount: 46, amountConfidence: 0.6, amountDemotion: 'discount', direction: 'debit' }));
      }
    });

    it('reads the bare total before its tax in parentheses, or after a count there whose line prints a sign, over a smaller item', () => {
      for (const text of ['Shop\nTea $20.00\nTotal 46 (Tax $3.68)', 'Shop\nTea $42.32\n(2 pcs, Tax $3.68) 46']) {
        expect(parseReceiptOcrText(text))
          .withContext(text)
          .toEqual(jasmine.objectContaining({ amount: 46, amountConfidence: 0.8, direction: 'debit', directionConfidence: 0 }));
      }
    });

    it('reads the total an item repeats, sure, where a count of the items and a number after the total come to it', () => {
      expect(parseReceiptOcrText('Shop\nTea (2) $10.00\nTotal $10.00\nDeposit (8) $1.00')).toEqual(
        jasmine.objectContaining({ amount: 10, amountConfidence: 0.8 }),
      );
    });

    it('counts no regular price in parentheses among the items a discount is taken from', () => {
      expect(parseReceiptOcrText('Shop\nTea (was $5.00) $4.00\nCake $8.00\nCoupon -$5.00\nTotal $7.00')).toEqual(
        jasmine.objectContaining({ amount: 7, amountConfidence: 0.6, amountDemotion: 'discount', direction: 'debit' }),
      );
    });

    it('names the first rule that moved the reading: an aside, then a count, then the cash tendered, then a discount, then a missing mark', () => {
      const cases: [text: string, amount: number, amountDemotion: string][] = [
        ['Shop\nItem $3.00\nCoupon -$1.00\nTotal $2.00', 2, 'discount'],
        ['Shop\nItem $3.00\nCoupon -$1.00\nTotal $2.00\nBalance 40.00', 2, 'discount'],
        ['Shop\nTotal $15.00\nCash $20.00\nChange $5.00\nBalance 40.00', 15, 'tender'],
        ['Shop\nTotal $15.01\nBalance 40.00', 15.01, 'unmarked'],
        ['Shop\nItem 72 $3.00\nCoupon -$1.00\nTotal $2.00', 2, 'count'],
        ['Shop\nItem $5.00\nDeposit -$2.00\nTotal $3.00', 3, 'tender'],
        ['Shop\nCash $50.00\n(Total $43.10)\nChange $6.90\nStore 72', 43.1, 'aside'],
        ['Shop\nItem 72 $43.10\nCash $50.00\nChange $6.90', 43.1, 'count'],
        ['Shop\nRoom 412 $89.00\n(Reg $99.00)', 89, 'aside'],
      ];
      for (const [text, amount, amountDemotion] of cases) {
        expect(parseReceiptOcrText(text))
          .withContext(text)
          .toEqual(jasmine.objectContaining({ amount, amountConfidence: 0.6, amountDemotion }));
      }
    });
  });

  describe('a labelled aside in parentheses', () => {
    const graded = (
      amount: number,
      amountConfidence: number,
      direction: 'credit' | 'debit',
      directionConfidence: number,
    ) => jasmine.objectContaining({ amount, amountConfidence, direction, directionConfidence });

    it('reads the total beside a regular price in parentheses, flagged', () => {
      for (const text of ['Shop\nTotal $12.50\n(Reg $15.00)', 'Shop\nTotal $12.50\n($15.00 reg)']) {
        expect(parseReceiptOcrText(text))
          .withContext(text)
          .toEqual(
            jasmine.objectContaining({
              amount: 12.5,
              amountConfidence: 0.6,
              amountDemotion: 'aside',
              direction: 'debit',
              directionConfidence: 0.3,
            }),
          );
      }
    });

    it('reads the total beside a regular price or a balance in parentheses that a dash joins to its word, in Thai, Hebrew, Devanagari and Arabic, flagged', () => {
      const cases: [text: string, amount: number][] = [
        ['ร้าน\nกาแฟ (ปกติ-฿150.00) ฿120.00\nรวม ฿120.00', 120],
        ['חנות\nסה"כ ₪120.00\n(יתרה-₪850.00)', 120],
        ['दुकान\nचाय ₹120.00 (एमआरपी-₹150.00)\nकुल ₹120.00', 120],
        ['متجر\nشاي (السعر-$150.00) $120.00\nالمجموع $120.00', 120],
      ];
      for (const [text, amount] of cases) {
        expect(parseReceiptOcrText(text)).withContext(text).toEqual(graded(amount, 0.6, 'debit', 0.3));
      }
    });

    it('reads an aside in fullwidth parentheses, in any script', () => {
      expect(parseReceiptOcrText('店\n合計 ¥1,280\n（定価 ¥1,580）')).toEqual(
        graded(1280, 0.6, 'debit', 0.3),
      );
    });

    it("reads a refund's mark off the total the aside outranked", () => {
      expect(parseReceiptOcrText('REFUND\nTotal -$12.50\n(Reg $15.00)')).toEqual(
        graded(12.5, 0.6, 'credit', 0.5),
      );
    });

    it('reads an aside Vision handed back across two lines', () => {
      expect(parseReceiptOcrText('Shop\nTotal\n$12.50\n(Reg\n$15.00)')).toEqual(
        graded(12.5, 0.6, 'debit', 0.3),
      );
    });

    it('grades an aside it reads for want of anything else in its tier, flagged', () => {
      expect(parseReceiptOcrText('Shop\nTotal 12.50\n(Reg $15.00)')).toEqual(
        graded(15, 0.6, 'debit', 0.3),
      );
      expect(parseReceiptOcrText('店\n合計 980\n(内税 ¥72)')).toEqual(graded(72, 0.6, 'debit', 0.3));
    });

    it('reads past a price with tax, or a total, printed as an aside, and asks about the amount and the type', () => {
      expect(parseReceiptOcrText('店\n合計 ¥1,180\n(税込¥1,298)')).toEqual(
        graded(1180, 0.6, 'debit', 0.3),
      );
      expect(parseReceiptOcrText('店\n合計 ¥1,000\n（税込 ¥1,100）')).toEqual(
        graded(1000, 0.6, 'debit', 0.3),
      );
      expect(parseReceiptOcrText('REFUND\nJacket $59.99\nTax $4.80\n(Total $64.79)')).toEqual(
        graded(59.99, 0.6, 'debit', 0.3),
      );
      expect(parseReceiptOcrText('REFUND\n(Total $64.79)')).toEqual(graded(64.79, 0.8, 'debit', 0.3));
      expect(parseReceiptOcrText('返品\nジャケット 5,980円\n消費税 598円\n(6,578円)')).toEqual(
        graded(5980, 0.38, 'debit', 0.3),
      );
    });

    it('asks about the type where the figure read is printed again as a labelled aside', () => {
      for (const text of ['REFUND\nTea ¥4,493\n(Total ¥4,493)', 'REFUND\nTea\n¥4,493\n(Total\n¥4,493)']) {
        expect(parseReceiptOcrText(text)).withContext(text).toEqual(graded(4493, 0.8, 'debit', 0.3));
      }
    });

    it('keeps a credit printed on the figure read, beside an aside or inside labelled parentheses', () => {
      for (const text of [
        'REFUND\nJacket $59.99\nTax $4.80\n($64.79)',
        'REFUND\nJacket $59.99\nTax $4.80\n(Refund -$64.79)',
      ]) {
        expect(parseReceiptOcrText(text)).withContext(text).toEqual(graded(64.79, 0.8, 'credit', 0.5));
      }
      expect(parseReceiptOcrText('REFUND\nTotal -$12.50\n(Reg $15.00)')).toEqual(
        graded(12.5, 0.6, 'credit', 0.5),
      );
    });

    describe('what it leaves alone', () => {
      it('keeps an aside that is the only figure on the receipt', () => {
        expect(parseReceiptOcrText('Shop\n(Reg $15.00)')).toEqual(graded(15, 0.8, 'debit', 0.3));
      });

      it("reads a sign's capitals and the receipt's currency code as money, not a word", () => {
        expect(parseReceiptOcrText('Shop\nJacket $5.00\nTotal (US$ 12.50)')).toEqual(
          graded(12.5, 0.8, 'credit', 0.5),
        );
        expect(parseReceiptOcrText('Shop\nJacket $5.00\nTotal (US$12.50)')).toEqual(
          graded(12.5, 0.8, 'credit', 0.5),
        );
      });

      it("asks about the type of a purchase whose own total stands in parentheses with the receipt's code or with a space inside, which a refund prints the same", () => {
        const cases: [text: string, amount: number][] = [
          ['Shop\nJacket 59.99 USD\nTax 4.80 USD\nTotal (USD 64.79)', 64.79],
          ['Laden\nSumme (16,04 EUR)', 16.04],
          ['Shop\nTotal ( $16.04 )', 16.04],
          ['店\n合計 （ ¥1,280 ）', 1280],
        ];
        for (const [text, amount] of cases) {
          expect(parseReceiptOcrText(text)).withContext(text).toEqual(graded(amount, 0.8, 'debit', 0.3));
        }
      });

      it('grades a second currency in parentheses under a total whose own mark is no sign, and asks about the type', () => {
        for (const text of ['Sklep\nSuma 68,50 zł\n(16,04 EUR)', 'Butik\nTotal 185,00 kr\nBeløp (16,04 EUR)']) {
          expect(parseReceiptOcrText(text))
            .withContext(text)
            .toEqual(
              jasmine.objectContaining({
                amount: 16.04,
                amountConfidence: 0.6,
                amountDemotion: 'unmarked',
                direction: 'debit',
                directionConfidence: 0.3,
              }),
            );
        }
      });

      it('reads a figure printed negative inside labelled parentheses as the total, never an aside', () => {
        expect(parseReceiptOcrText('REFUND\nJacket $59.99\nTax $4.80\n(Refund -$64.79)')).toEqual(
          graded(64.79, 0.8, 'credit', 0.5),
        );
        expect(parseReceiptOcrText('返品\nジャケット ¥5,980\n消費税 ¥598\n(返金 -¥6,578)')).toEqual(
          graded(6578, 0.8, 'credit', 0.5),
        );
      });

      it('still counts an aside in the cash the total was change for', () => {
        expect(parseReceiptOcrText('Shop\nTotal $43.10\nCash $50.00\n(Change $6.90)')).toEqual(
          graded(43.1, 0.6, 'debit', 0),
        );
      });

      it("counts an aside of the total's value as a copy of it", () => {
        expect(parseReceiptOcrText('Shop\nTotal -$12.50\n(Card $12.50)')).toEqual(
          graded(12.5, 0.8, 'debit', 0.3),
        );
      });

      it('reads a figure after a parenthesis nothing closes as an aside', () => {
        for (const text of ['Shop\nTotal $12.50\n(Reg $15.00', 'Shop\nTotal\n$12.50\n(Reg\n$15.00']) {
          const result = parseReceiptOcrText(text);
          expect(result).withContext(text).toEqual(graded(12.5, 0.6, 'debit', 0.3));
          expect(result.amountDemotion).withContext(text).toBe('aside');
        }
      });

      it('reads no aside into the line after an unclosed parenthesis where that line has a word of its own', () => {
        for (const text of ['Shop\n(Open 9-5\nTotal $12.50', 'Shop\nItem $3.00\nTotal ($12.50']) {
          const result = parseReceiptOcrText(text);
          expect(result).withContext(text).toEqual(jasmine.objectContaining({ amount: 12.5, amountConfidence: 0.8 }));
          expect(result.amountDemotion).withContext(text).toBeUndefined();
        }
      });

      it('reads past a total printed after a parenthesis that never closes, flagged, the cost of the rule', () => {
        const result = parseReceiptOcrText('Shop\nItem $3.00\nTotal (incl. tax $12.50');
        expect(result).toEqual(graded(3, 0.6, 'debit', 0.3));
        expect(result.amountDemotion).toBe('aside');
      });

      it('reads a regular price printed with no parenthesis as the total, the known gap', () => {
        expect(parseReceiptOcrText('Shop\nTotal $12.50\nReg. Price $15.00')).toEqual(graded(15, 0.8, 'debit', 0));
      });

      it('reads a label glued to its sign as a label, and the figure as an aside', () => {
        const result = parseReceiptOcrText('Shop\nTotal $12.50\n(REG$15.00)');
        expect(result).toEqual(graded(12.5, 0.6, 'debit', 0.3));
        expect(result.amountDemotion).toBe('aside');
      });

      it("keeps the capitals a currency is written with as the sign's own", () => {
        for (const text of [
          'Shop\nTotal -HK$12.50',
          'Shop\nTotal -NT$12.50',
          'Shop\nTotal (US$12.50)',
          'Shop\nTotal (S$12.50)',
          'Shop\nTotal -USD$12.50',
        ]) {
          expect(parseReceiptOcrText(text)).withContext(text).toEqual(graded(12.5, 0.8, 'credit', 0.5));
        }
      });

      it('reads a word that is also a currency code as the capitals of the sign it is glued to, the known gap', () => {
        expect(parseReceiptOcrText('Shop\nTotal $12.50\n(ALL$15.00)')).toEqual(graded(15, 0.8, 'credit', 0.5));
        expect(parseReceiptOcrText('Shop\nTotal $12.50\n(ALL$ 15.00)'))
          .withContext('the sign one space from the figure')
          .toEqual(graded(15, 0.8, 'credit', 0.5));
      });
    });
  });

  describe('which way the money moved', () => {
    const reading = (amount: number, direction: 'credit' | 'debit', directionConfidence: number) =>
      jasmine.objectContaining({ amount, direction, directionConfidence });

    it('reads a negative mark on the total as a credit and keeps the amount positive', () => {
      expect(parseReceiptOcrText('Shop\nTotal -$12.50'))
        .withContext('the tier grade, 0.8: the figure was read as money, not skipped as a negative number')
        .toEqual(
          jasmine.objectContaining({
            amount: 12.5,
            amountConfidence: 0.8,
            direction: 'credit',
            directionConfidence: 0.5,
          }),
        );
      for (const line of [
        '-$12.50',
        'Total:-$12.50',
        'Total: -$12.50',
        'Total -12.50 USD',
        'Total $-12.50',
        'Total −$12.50',
        'Total –$12.50',
        'Total ﹣$12.50',
        'Total －$12.50',
        'Total △$12.50',
        'Total ▲$12.50',
        'Total ($12.50)',
        'Total （$12.50）',
        'Total -HK$12.50',
        'Total (US$12.50)',
      ]) {
        expect(parseReceiptOcrText(`Shop\n${line}`))
          .withContext(line)
          .toEqual(reading(12.5, 'credit', 0.5));
      }
    });

    it('reads a whole number printed negative beside money as the total, never a count', () => {
      expect(parseReceiptOcrText('Shop\nTotal -20 Tax $1.00')).toEqual(
        jasmine.objectContaining({
          amount: 20,
          amountConfidence: 0.8,
          direction: 'credit',
          directionConfidence: 0.5,
        }),
      );
    });

    it('reads an East Asian accounting triangle as a credit, glued or spaced', () => {
      expect(parseReceiptOcrText('店舗\n合計▲1,280')).toEqual(reading(1280, 'credit', 0.5));
      expect(parseReceiptOcrText('店舗\n合計 ▲¥1,280')).toEqual(reading(1280, 'credit', 0.5));
      expect(parseReceiptOcrText('店舗\n合計 ▲ 1,280')).toEqual(reading(1280, 'credit', 0.5));
      expect(parseReceiptOcrText('店舗\n合計 ▲ ¥1,280')).toEqual(reading(1280, 'credit', 0.5));
      expect(parseReceiptOcrText('店舗\n合計\u3000▲\u30001,280')).toEqual(
        reading(1280, 'credit', 0.5),
      );
    });

    it('reads a minus after the fullwidth colon a CJK receipt prints as a credit', () => {
      expect(parseReceiptOcrText('店舗\n合計：-¥1,280')).toEqual(reading(1280, 'credit', 0.5));
    });

    it('reads a minus glued to a Han or Hangul label as a credit', () => {
      expect(parseReceiptOcrText('Shop\n合計-1,280')).toEqual(reading(1280, 'credit', 0.5));
      expect(parseReceiptOcrText('Shop\n合計-¥1,280')).toEqual(reading(1280, 'credit', 0.5));
      expect(parseReceiptOcrText('Shop\n합계-5,900')).toEqual(reading(5900, 'credit', 0.5));
    });

    it('reads a minus glued to a Thai, Devanagari, Hebrew or Arabic label as a mark that asks about the type', () => {
      for (const text of [
        'คืนเงิน\nรวม-฿500.00',
        'คืนเงิน\nรวม-500.00',
        'คืนเงิน\nรวม-500 ฿',
        'คืนเงิน\nรวมทั้งสิ้น-฿500.00',
        'वापसी\nकुल-₹500.00',
        'वापसी\nकुल राशि-₹500.00',
        'זיכוי\nסה"כ-₪500.00',
        'استرداد\nالإجمالي-$500.00',
      ]) {
        expect(parseReceiptOcrText(text)).withContext(text).toEqual(reading(500, 'debit', 0.3));
      }
    });

    it('reads the total under a cash that an invisible direction mark parts from the minus of its change, in Hebrew and in Arabic, flagged', () => {
      const cases: [text: string, amount: number][] = [
        ['מכולת\nקפה ₪45.00\nסה"כ ₪45.00\nמזומן ₪50.00\nעודף \u200F-5.00', 45],
        ['متجر\nالمجموع $108.36\nنقد $110.00\nالباقي \u200E-1.64', 108.36],
      ];
      for (const [text, amount] of cases) {
        expect(parseReceiptOcrText(text))
          .withContext(text)
          .toEqual(jasmine.objectContaining({ amount, amountConfidence: 0.6, amountDemotion: 'tender', direction: 'debit' }));
      }
    });

    it('reads no refund past the invisible marks that set the direction of a right-to-left text, the known gap, and asks past the one of the Arabic script', () => {
      for (const line of [
        'סה"כ\u200F-₪500.00',
        'סה"כ-\u200E₪500.00',
        'סה"כ-₪\u200F500.00',
        'סה"כ \u200E-₪500.00',
        '\u2067סה"כ\u2069-₪500.00',
      ]) {
        expect(parseReceiptOcrText(`זיכוי\n${line}`)).withContext(JSON.stringify(line)).toEqual(reading(500, 'debit', 0));
      }
      expect(parseReceiptOcrText('استرداد\nالمجموع\u061C-$500.00')).toEqual(reading(500, 'debit', 0.3));
    });

    it('reads no mark from a Hebrew maqaf in place of the minus, or a minus after an Arabic vowel mark, the known gap', () => {
      expect(parseReceiptOcrText('זיכוי\nסה"כ\u05BE₪500.00')).toEqual(reading(500, 'debit', 0));
      expect(parseReceiptOcrText('استرداد\nالمجموع\u064F-$500.00')).toEqual(reading(500, 'debit', 0));
    });

    it('takes a discount printed with a minus glued to a Thai label off the total it leaves', () => {
      expect(parseReceiptOcrText('ร้าน\nกาแฟ ฿100.00\nส่วนลด-฿20.00\nรวม ฿80.00')).toEqual(
        jasmine.objectContaining({ amount: 80, amountConfidence: 0.6, direction: 'debit', directionConfidence: 0 }),
      );
    });

    it('reads the total a discount leaves where the total or the item stands in a print a purchase and a refund share, flagged', () => {
      const cases: [text: string, amount: number, directionConfidence: number][] = [
        ['ร้าน\nกาแฟ ฿67.00\nส่วนลด -฿9.00\nรวม-฿58.00', 58, 0.3],
        ['Shop\nTea 18.00 EUR\nCoupon -2.00 EUR\nTotal (16.00 EUR)', 16, 0.3],
        ['Shop\nTea $18.00\nCoupon -$2.00\nTotal ( $16.00 )', 16, 0.3],
        ['Shop\nTea $3.10\nCake $15.20\nCoupon -$6.00\nTotal ( $12.30 )', 12.3, 0.3],
        ['Shop\nCake ( $2.00 )\nTea $18.00\nCoupon -$3.00\nTotal $17.00', 17, 0],
        ['ร้าน\nกาแฟ-฿67.00\nส่วนลด -฿9.00\nรวม ฿58.00', 58, 0],
        ['REFUND\nTea 33.00 EUR\nCake 0.95 EUR\nCoupon -8.48 EUR\nTotal (25.47 EUR)\nVISA -25.47 EUR', 25.47, 0.3],
      ];
      for (const [text, amount, directionConfidence] of cases) {
        expect(parseReceiptOcrText(text))
          .withContext(text)
          .toEqual(
            jasmine.objectContaining({
              amount,
              amountConfidence: 0.6,
              amountDemotion: 'discount',
              direction: 'debit',
              directionConfidence,
            }),
          );
      }
    });

    it('moves the reading off an item a dash joins to its price as off one printed plain, to a bare total or to what a joined discount leaves', () => {
      expect(parseReceiptOcrText('ร้าน\nกาแฟ-฿45.00\nเค้ก ฿5.00\nรวม 50.00')).toEqual(
        jasmine.objectContaining({ amount: 50, amountConfidence: 0.6, amountDemotion: 'unmarked', directionConfidence: 0 }),
      );
      expect(parseReceiptOcrText('ร้าน\nกาแฟ-฿45.00\nส่วนลด-฿5.00\nรวม ฿40.00')).toEqual(
        jasmine.objectContaining({ amount: 40, amountConfidence: 0.6, amountDemotion: 'discount', directionConfidence: 0 }),
      );
    });

    it('asks about the type where a dash joins an item to a price its total repeats, in Thai as in Han', () => {
      expect(parseReceiptOcrText('ร้าน\nกาแฟ-฿45.00\nรวม ฿45.00')).toEqual(reading(45, 'debit', 0.3));
      expect(parseReceiptOcrText('店\n緑茶-¥480\n合計 ¥480')).toEqual(reading(480, 'debit', 0.3));
    });

    it('reads a minus inside an opening parenthesis as a credit', () => {
      expect(parseReceiptOcrText('Shop\n(-12.50)')).toEqual(reading(12.5, 'credit', 0.5));
      expect(parseReceiptOcrText('Shop\n(-$12.50)')).toEqual(reading(12.5, 'credit', 0.5));
      expect(parseReceiptOcrText('店\n（-¥1,280）')).toEqual(reading(1280, 'credit', 0.5));
    });

    it('reads a minus after an equals sign as a credit', () => {
      expect(parseReceiptOcrText('Shop\n=-12.50')).toEqual(reading(12.5, 'credit', 0.5));
      expect(parseReceiptOcrText('店\n＝-1,280')).toEqual(reading(1280, 'credit', 0.5));
    });

    it('reads parentheses as a credit only around a figure written like money', () => {
      expect(parseReceiptOcrText('Shop\nTotal (12.50)')).toEqual(reading(12.5, 'credit', 0.5));
      expect(parseReceiptOcrText('店\n（¥1,280）')).toEqual(reading(1280, 'credit', 0.5));
    });

    it('reads accounting parentheses as a credit where the currency sign stands one space from the figure, before or after it', () => {
      expect(parseReceiptOcrText('Shop\nTotal (16,04 €)'))
        .withContext('the tier grade, 0.8: the sign still touches its figure')
        .toEqual(
          jasmine.objectContaining({
            amount: 16.04,
            amountConfidence: 0.8,
            currency: 'EUR',
            direction: 'credit',
            directionConfidence: 0.5,
          }),
        );
      for (const line of [
        'Total (16,04 €)',
        'Total (€ 16,04)',
        'Total (16.04 $)',
        'Total ($ 16.04)',
        'Total (US$ 16.04)',
        'Total (HK$ 16.04)',
        'Total （16,04 €）',
        'Total (16,04\u00A0€)',
        'Total (16,04\u202F€)',
        'Total (16,04\u2009€)',
        'Total (16,04\t€)',
        'Total (16,04\u3000€)',
        'Total (€\u00A016,04)',
      ]) {
        expect(parseReceiptOcrText(`Shop\n${line}`))
          .withContext(line)
          .toEqual(reading(16.04, 'credit', 0.5));
      }
      for (const line of ['合計 (¥ 1,280)', '合計 （¥ 1,280）', '合計 (1,280 ¥)']) {
        expect(parseReceiptOcrText(`店\n${line}`))
          .withContext(line)
          .toEqual(reading(1280, 'credit', 0.5));
      }
      for (const line of ['Total (1\u202F234,56 €)', 'Total (1\u00A0234,56 €)']) {
        expect(parseReceiptOcrText(`Shop\n${line}`))
          .withContext(`${line}: grouped with a narrow or a no-break space, the figure is whole`)
          .toEqual(reading(1234.56, 'credit', 0.5));
      }
    });

    it("reads parentheses around a figure and the receipt's own currency code as a mark that asks about the type", () => {
      for (const text of [
        'REFUND\nTotal (16.04 EUR)',
        'REFUND\nTotal (EUR 16.04)',
        'REFUND\nTotal (16.04EUR)',
        'REFUND\nTotal （16.04 EUR）',
        'REFUND\nMilk 7.02 EUR\nBread 9.02 EUR\n(16.04 EUR)',
        'REFUND\nTotal ($16.04 USD)',
      ]) {
        expect(parseReceiptOcrText(text)).withContext(text).toEqual(reading(16.04, 'debit', 0.3));
      }
      expect(parseReceiptOcrText('返品\n合計 (1280 JPY)')).toEqual(reading(1280, 'debit', 0.3));
    });

    it("reads parentheses around a figure and the receipt's own currency code with a space inside them as the same mark", () => {
      for (const line of [
        'Total ( 16.04 EUR )',
        'Total ( 16.04 EUR)',
        'Total (16.04 EUR )',
        'Total ( EUR 16.04 )',
        'Total （ 16.04 EUR ）',
      ]) {
        expect(parseReceiptOcrText(`REFUND\n${line}`)).withContext(line).toEqual(reading(16.04, 'debit', 0.3));
      }
      expect(parseReceiptOcrText('Laden\nJacke 59,99 EUR\nRabatt ( 10,00 EUR )\nSumme 49,99 EUR')).toEqual(
        jasmine.objectContaining({ amount: 49.99, amountConfidence: 0.6, amountDemotion: 'discount', directionConfidence: 0 }),
      );
    });

    it("keeps a purchase a purchase beside another currency's code in parentheses, or a word that is no code", () => {
      expect(parseReceiptOcrText('Laden\nSumme 16,04 EUR (17.50 USD)')).toEqual(
        jasmine.objectContaining({ amount: 16.04, direction: 'debit', directionConfidence: 0.3 }),
      );
      expect(parseReceiptOcrText('Shop\nTotal $16.04 (REG 18.00)')).toEqual(
        jasmine.objectContaining({ amount: 16.04, direction: 'debit', directionConfidence: 0.3 }),
      );
    });

    it("asks about the type of a purchase whose card line repeats its total in parentheses with the receipt's code", () => {
      expect(parseReceiptOcrText('Laden\nSumme 16,04 EUR\nKarte (16,04 EUR)')).toEqual(reading(16.04, 'debit', 0.3));
    });

    it('reads accounting parentheses with a space against either of them as a mark that asks about the type where a sign is inside', () => {
      for (const line of [
        'Total ( 16,04 € )',
        'Total (16,04 € )',
        'Total ( 16,04 €)',
        'Total ( $16.04 )',
        'Total ( $ 16.04 )',
        'Total (US$16.04 )',
        'Total （ 16.04€ ）',
        'Total (\u00A0€16,04\u00A0)',
      ]) {
        expect(parseReceiptOcrText(`REFUND\n${line}`)).withContext(line).toEqual(reading(16.04, 'debit', 0.3));
      }
    });

    it('reads no credit from a figure set apart by spaces in parentheses with no sign inside', () => {
      expect(parseReceiptOcrText('Shop\nTotal ( 16.04 )')).toEqual(reading(16.04, 'debit', 0));
      expect(parseReceiptOcrText('Shop\nMilk ( 2 ) $16.04')).toEqual(reading(16.04, 'debit', 0));
    });

    it('reads a figure grouped with plain spaces whole, as a credit, where accounting parentheses hold it and no other money is printed', () => {
      for (const line of [
        'Total (1 234,56 €)',
        'Total (€1 234,56)',
        'Total (1 234,56)',
      ]) {
        expect(parseReceiptOcrText(`REFUND\n${line}`)).withContext(line).toEqual(reading(1234.56, 'credit', 0.5));
      }
      for (const line of ['Total (1 234,56 EUR)', 'Total ( 1 234,56 € )']) {
        expect(parseReceiptOcrText(`REFUND\n${line}`)).withContext(line).toEqual(reading(1234.56, 'debit', 0.3));
      }
      expect(parseReceiptOcrText('Storno\nSumme (12 345 678 ₩)')).toEqual(reading(12345678, 'credit', 0.5));
      expect(parseReceiptOcrText('Storno\nSumme (1 234,56 €)\nVISA (1 234,56 €)')).toEqual(reading(1234.56, 'credit', 0.5));
      expect(parseReceiptOcrText('Storno\nSumme (1 234,56 €)\nBon 4711')).toEqual(reading(1234.56, 'credit', 0.5));
    });

    it('keeps a count and a price of three digits apart where only a space parts them in parentheses and the total is smaller', () => {
      expect(parseReceiptOcrText('Shop\nTea (2 150,00 €) 300,00 €\nTotal 300,00 €')).toEqual(reading(300, 'debit', 0));
      expect(parseReceiptOcrText('Shop\nTea (2 150,00 €)\nTotal 300,00 €')).toEqual(reading(300, 'debit', 0));
      expect(parseReceiptOcrText('Shop\nTea (2 150,00 €) 300,00 €\nPen 20,00 €\nTotal 320,00 €')).toEqual(
        reading(320, 'debit', 0),
      );
    });

    it("keeps a count and a price of three digits apart where the receipt prints its other money with no mark, the item's line or a dearer one", () => {
      expect(parseReceiptOcrText('Shop\nTea (2 150,00 €)\nTotal 300,00')).toEqual(
        jasmine.objectContaining({ amount: 150, amountConfidence: 0.6, amountDemotion: 'unmarked', direction: 'debit' }),
      );
      expect(parseReceiptOcrText('Shop\nRice (2 892 KRW) 1,784\nCake 9,200\nTotal 10,984')).toEqual(
        jasmine.objectContaining({ amount: 10984, amountConfidence: 0.6, amountDemotion: 'unmarked', direction: 'debit' }),
      );
    });

    it('reads an item, or the last groups, in place of a refund total grouped with plain spaces that the items printed before it come to, the known gap', () => {
      expect(parseReceiptOcrText('REFUND\nMilk 1.200,00 €\nBread 34,56 €\nTotal (1 234,56 €)')).toEqual(
        reading(1200, 'debit', 0),
      );
      expect(parseReceiptOcrText('REFUND\nMilk -1.200,00 €\nBread -34,56 €\nTotal (1 234,56 €)')).toEqual(
        reading(1200, 'credit', 0.5),
      );
      expect(parseReceiptOcrText('REFUND\nMilk (1 000,00 €)\nBread (234,56 €)\nTotal (1 234,56 €)')).toEqual(
        reading(234.56, 'debit', 0.3),
      );
      expect(parseReceiptOcrText('REFUND\nMilk 1.200,00\nBread 34,56\nTotal (1 234,56 EUR)')).toEqual(
        jasmine.objectContaining({ amount: 234.56, amountConfidence: 0.6, amountDemotion: 'unmarked', direction: 'debit' }),
      );
    });

    it('reads the total beside a larger figure grouped with plain spaces in parentheses: a balance, a regular price, another currency, or a count and its price', () => {
      const cases: [text: string, amount: number, grade: number][] = [
        ['Shop\nTea 600,00 €\nCake 500,00 €\nTotal 1.100,00 €\nBalance (2 050,00 €)', 1100, 0.8],
        ['Shop\nPen 1.200,00 €\nTotal 1.200,00 €\nBalance (2 400,00 €)', 1200, 0.8],
        ['Laden\nSumme 99,00 €\nGuthaben (1 050,00 €)', 99, 0.8],
        ['Laden\nStatt (1 100,00 €)\nSumme 990,00 €', 990, 0.8],
        ['Laden\nJacke (1 500,00 €) 1.200,00 €\nSumme 1.200,00 €', 1200, 0.8],
        ['Shop\nTotal 250,00 € (10 200 ₴)', 250, 0.8],
        ['Laden\nWein (6 250 €) 250 €\nSumme 250 €', 250, 0.8],
        ['Shop\nTickets (3 150.00) 450.00\nTotal 450.00', 450, 0.5],
        ['Laden\nTisch 600,00 €\nStuhl 450,00 €\nRegulär (1 050,00 €)\nSumme 990,00 €', 990, 0.8],
        ['Laden\nTisch 600,00 €\nStuhl 450,00 €\nRegulär (1 050,00 €) 990,00 €', 990, 0.8],
        ['Boutique\nVeste 700,00 €\nRobe 500,00 €\nPrix normal (1 200,00 €)\nTotal 960,00 €', 960, 0.8],
        ['Laden\nSumme 900,00 €\nErsparnis 150,00 €\nRegulär (1 050,00 €)', 900, 0.8],
        ['Laden\nSumme 900 €\nRegulär (1 050 €)', 900, 0.8],
        ['Boutique\nTotal 990,00 €\nVous économisez 110,00 €\nPrix normal (1 100,00 €)', 990, 0.8],
        ['Laden\nRechnung 900,00 €\nOffen alt 150,00 €\nOffen neu (1 050,00 €)', 900, 0.8],
        ['Sklep\nSuma 900,00 PLN\nOszczędzasz 150,00 PLN\nCena regularna (1 050,00 PLN)', 900, 0.8],
      ];
      for (const [text, amount, grade] of cases) {
        expect(parseReceiptOcrText(text))
          .withContext(text)
          .toEqual(jasmine.objectContaining({ amount, amountConfidence: grade, direction: 'debit', directionConfidence: 0 }));
      }
    });

    it('reads the total beside a larger figure grouped with plain spaces in parentheses where the total stands in a print a refund shares, and asks about its type', () => {
      for (const text of [
        'Laden\nSumme (500,00 EUR)\nGuthaben (2 050,00 €)',
        'Laden\nStatt (2 050,00 €)\nSumme ( 500,00 € )',
      ]) {
        expect(parseReceiptOcrText(text)).withContext(text).toEqual(reading(500, 'debit', 0.3));
      }
    });

    it('keeps two numbers in parentheses apart where a larger figure with no mark is printed, which one figure would outrank by its mark alone', () => {
      expect(parseReceiptOcrText('Shop\nTotal 950,00 €\nPoints 3,261\nBalance (1 922,00 €)')).toEqual(
        jasmine.objectContaining({ amount: 950, amountConfidence: 0.6, amountDemotion: 'unmarked', direction: 'debit' }),
      );
      expect(parseReceiptOcrText('Shop\nTea (2 150 KRW) 300\nCake 9,200\nTotal 9,500').amountConfidence).toBe(0.6);
    });

    it('takes no labelled aside for proof that a smaller figure grouped with plain spaces in parentheses is one: the total is read, flagged', () => {
      for (const text of [
        'Shop\nTea (Reg 3.000,00 €) 1.500,00 €\nTotal 1.500,00 €\nBalance (2 189,45 €)',
        'Shop\nTea (Reg\n3.000,00 €) 1.500,00 €\nTotal 1.500,00 €\nBalance (2 189,45 €)',
      ]) {
        expect(parseReceiptOcrText(text))
          .withContext(text)
          .toEqual(
            jasmine.objectContaining({ amount: 1500, amountConfidence: 0.6, amountDemotion: 'aside', direction: 'debit' }),
          );
      }
    });

    it('reads a count of one and its price of three digits apart in parentheses where the card line prints that price negative, and asks about the type', () => {
      expect(parseReceiptOcrText('Laden\nHotel (1 250,00 €)\nVISA -250,00 €')).toEqual(reading(250, 'debit', 0.3));
      expect(parseReceiptOcrText('REFUND\nTotal (1 250,00 €)\nVISA -1.250,00 €')).toEqual(reading(1250, 'credit', 0.5));
    });

    it('reads a refund total printed negative over a larger balance grouped with plain spaces in parentheses, as a credit', () => {
      for (const text of [
        'Storno\nSumme -150,00 €\nGuthaben (1 050,00 €)',
        'Refund\nTotal (€150.00)\nBalance (€1 050.00)',
        '店\n合計 ▲¥600\n残高 (¥1 500)',
      ]) {
        expect(parseReceiptOcrText(text)).withContext(text).toEqual(
          reading(text.startsWith('店') ? 600 : 150, 'credit', 0.5),
        );
      }
    });

    it('reads a bare total beside a count and a unit price of three digits in parentheses where the total is that price or the count times it', () => {
      const cases: [text: string, amount: number][] = [
        ['Shop\nLatte (1 118 KRW) 118\nTotal 118', 118],
        ['店\n緑茶 (1 150 JPY) 150\n合計 150', 150],
        ['카페\n라떼 (1 500 KRW)\n합계 500', 500],
        ['Hotel\nZimmer (1 250.00 CHF)\nTotal 250.-', 250],
        ['Laden\nHotel (1 250 €)\nSumme 250', 250],
        ['Shop\nLatte (2 118 KRW)\nTotal 118', 118],
        ['Shop\nTea (1 741.00 USD)\nLimit (1 482.00 USD)\nTotal 741', 741],
      ];
      for (const [text, amount] of cases) {
        expect(parseReceiptOcrText(text)).withContext(text).toEqual(reading(amount, 'debit', 0));
      }
      for (const [text, amount] of [
        ['Shop\nLatte (6 118 KRW) 708\nTotal 708', 118],
        ['Shop\nTea (2 150 JPY) 300\nTotal 300', 150],
      ] as const) {
        expect(parseReceiptOcrText(text))
          .withContext(text)
          .toEqual(jasmine.objectContaining({ amount, amountConfidence: 0.6, amountDemotion: 'count', direction: 'debit' }));
      }
    });

    it('takes a count of one and a price of three digits in parentheses for two numbers under a dearer item, and reads the total a discount leaves of both', () => {
      for (const text of [
        'Shop\nCake 1.891,44 €\nTea (1 410,00 €)\nCoupon -575,36 €\nTotal 1.726,08 €',
        'Shop\nTea (1 410,00 €)\nCake 1.891,44 €\nCoupon -575,36 €\nTotal 1.726,08 €',
      ]) {
        expect(parseReceiptOcrText(text))
          .withContext(text)
          .toEqual(jasmine.objectContaining({ amount: 1726.08, amountConfidence: 0.6, amountDemotion: 'discount', direction: 'debit' }));
      }
    });

    it('reads a bare total printed negative beside a larger figure grouped with plain spaces in parentheses on its line, a balance or another currency', () => {
      expect(parseReceiptOcrText('REFUND\nTotal -2390 (3 585 KRW)')).toEqual(reading(2390, 'credit', 0.5));
      expect(parseReceiptOcrText('Storno\nSumme -950 Guthaben (1 050,00 €)')).toEqual(reading(950, 'credit', 0.5));
    });

    it('reads one of two equal items over a refund total grouped with plain spaces, which an item and its total look the same as, the known gap', () => {
      expect(parseReceiptOcrText('REFUND\nTea 600,00 €\nTea 600,00 €\nTotal (1 200,00 €)')).toEqual(
        reading(600, 'debit', 0),
      );
    });

    it('reads the last groups of a refund total grouped with plain spaces where the items above it come to less, the known gap', () => {
      expect(parseReceiptOcrText('REFUND\nMilk 34,56 €\nTotal (1 234,56 €)')).toEqual(reading(234.56, 'debit', 0));
    });

    it('reads the tax, the unit price or an item over a refund total grouped with plain spaces that prints its tax or its count beside it, the known gap', () => {
      const cases: [text: string, amount: number][] = [
        ['Storno\nSumme (1 190,00 €)\nMwSt 190,00 €', 190],
        ['Avoir\nTVA 20% 200,00 €\nTotal TTC (1 200,00 €)', 200],
        ['Storno\n2 x 617,28 €\nSumme (1 234,56 €)', 617.28],
        ['Storno\nMilch 1.200,00 €\nBrot 34,56 €\nSumme (1 234,56 €)\nMwSt 80,00 €', 1200],
      ];
      for (const [text, amount] of cases) {
        expect(parseReceiptOcrText(text)).withContext(text).toEqual(reading(amount, 'debit', 0));
      }
    });

    it('reads the dearest item over a regular price grouped with plain spaces that the items come to where the smaller total is a bare whole number, the known gap', () => {
      expect(
        parseReceiptOcrText('Laden\nTee 700,00 €\nKuchen 500,00 €\nRegulär (1 200,00 €)\nSumme 960'),
      ).toEqual(reading(700, 'debit', 0));
    });

    it('reads a count of one and its price of three digits as one figure, a credit, where nothing else is printed, the cost of the refund total that prints alike', () => {
      expect(parseReceiptOcrText('Laden\nHotel (1 250,00 €)')).toEqual(reading(1250, 'credit', 0.5));
    });

    it('reads the item over a discount grouped with plain spaces in accounting parentheses, which a count of one and an item under a dearer one print alike, the known gap', () => {
      expect(
        parseReceiptOcrText('Laden\nJacke 2.500,00 €\nRabatt (1 000,00 €)\nSumme 1.500,00 €'),
      ).toEqual(reading(2500, 'debit', 0));
    });

    it('keeps digits and spaces apart in parentheses that hold a mark, a word, or neither a sign nor cents', () => {
      expect(parseReceiptOcrText('Shop\nTea (2 x 150,00) 300,00 €\nTotal 300,00 €')).toEqual(reading(300, 'debit', 0));
      expect(parseReceiptOcrText('Shop\nWater (1 500 ml) $3.00\nTotal $3.00')).toEqual(
        jasmine.objectContaining({ amount: 3, direction: 'debit' }),
      );
      expect(parseReceiptOcrText('Shop\nTotal 9\nPoints (2 500)')).toEqual(reading(500, 'debit', 0));
    });

    it('reads a euro refund slip whose total alone stands in spaced accounting parentheses as a credit', () => {
      for (const text of [
        'REFUND\nTotal (16,04 €)',
        'REFUND\n(16,04 €)',
        'REFUND\nMilk 7,02 €\nBread 9,02 €\n(16,04 €)',
        'REFUND\nMilk 7,02 €\nBread 9,02 €\nTotal (16,04 €)',
        'REFUND\nMilk -7,02 €\nBread -9,02 €\nTotal (16,04 €)',
        'REFUND\nMilk -16,04 €\nTotal (16,04 €)',
        'Storno\nSumme (€ 16,04)',
      ]) {
        expect(parseReceiptOcrText(text)).withContext(text).toEqual(reading(16.04, 'credit', 0.5));
      }
    });

    it('reads the euro refund slip as the device returns it, every figure in spaced accounting parentheses, as a credit', () => {
      const slip = [
        'HARBOUR SUPPLIES',
        '2026-09-28 14:32',
        'REFUND',
        'Mooring rope 10m',
        'Subtotal',
        'Tax 7%',
        'TOTAL',
        'Returned to card ending 4242',
        '(14,99 €)',
        '(14,99 €)',
        '(1,05 €)',
        '(16,04 €)',
      ].join('\n');
      expect(parseReceiptOcrText(slip)).toEqual(
        jasmine.objectContaining({
          amount: 16.04,
          amountConfidence: 0.8,
          currency: 'EUR',
          direction: 'credit',
          directionConfidence: 0.5,
        }),
      );
    });

    it('asks about the type where a total is printed again in spaced accounting parentheses', () => {
      for (const text of ['Laden\nSumme 16,04 €\n(16,04 €)', 'Laden\nMilk 16,04 €\n(16,04 €)']) {
        expect(parseReceiptOcrText(text)).withContext(text).toEqual(reading(16.04, 'debit', 0.3));
      }
    });

    it('reads no credit from a mark that does not negate the winning figure', () => {
      const cases: [text: string, amount: number][] = [
        ['領収書\n金額 ¥10,000-', 10000],
        ['Cafe\nLatte - $4.50', 4.5],
        ['Shop\nSKU-1234', 1234],
        ['Shop\nTEL 03-3461-8901', 8901],
        ['Shop\nTEL (03)-3461', 3461],
        ['Shop\nNo.-123', 123],
        ['Shop\nアイスコーヒ-480\n合計 480', 480],
        ['Shop\n----$12.50', 12.5],
        ['Shop\nRef 12▲1,280', 1280],
        ['Shop\nTEL 03▲3461▲8901', 8901],
        ['Shop\nPoints (100)', 100],
      ];
      for (const [text, amount] of cases) {
        expect(parseReceiptOcrText(text))
          .withContext(text)
          .toEqual(reading(amount, 'debit', 0));
      }
      expect(parseReceiptOcrText('店\n(税込¥1,280)')).toEqual(reading(1280, 'debit', 0.3));
    });

    it('reads the mark on the winning figure, not anywhere on its line', () => {
      expect(parseReceiptOcrText('Shop\nItem-7 Total $12.50')).toEqual(reading(12.5, 'debit', 0));
      expect(parseReceiptOcrText('Shop\nTotal $12.50 (-$1.00 saved)')).toEqual(
        reading(12.5, 'debit', 0),
      );
    });

    it('reads no credit from a marked coupon on a purchase', () => {
      expect(
        parseReceiptOcrText('Shop\nCoffee $3.20\nCake $2.30\nCoupon -$1.00\nTotal $4.50'),
      ).toEqual(reading(4.5, 'debit', 0));
    });

    it('calls a total printed both marked and unmarked ambiguous, and never a credit', () => {
      expect(parseReceiptOcrText('Shop\nTotal $14.03\nVISA -$14.03')).toEqual(
        reading(14.03, 'debit', 0.3),
      );
      expect(parseReceiptOcrText('Shop\nRefund -$14.03\nOriginal sale $14.03')).toEqual(
        reading(14.03, 'debit', 0.3),
      );
      expect(parseReceiptOcrText('Shop\nRope -$14.03\nTotal -$14.03')).toEqual(
        reading(14.03, 'credit', 0.5),
      );
    });

    it('counts only the copies printed as money, so a time of the same value is no twin', () => {
      expect(
        parseReceiptOcrText(
          'HARBOUR SUPPLIES\n2026-09-28 14:32\nREFUND\nItem -$14.00\nTOTAL -$14.00',
        ),
      ).toEqual(reading(14, 'credit', 0.5));
      expect(parseReceiptOcrText('Shop\n-480\n480')).toEqual(reading(480, 'debit', 0.3));
    });

    it('reads the direction from the total that survives the cash-tendered demotion', () => {
      expect(parseReceiptOcrText('Shop\nTotal -$43.10\nCash $50.00\nChange $6.90')).toEqual(
        jasmine.objectContaining({
          amount: 43.1,
          amountConfidence: 0.6,
          direction: 'credit',
          directionConfidence: 0.5,
        }),
      );
    });

    it("asks about the type where the cash-tendered rule reads an item in place of a refund's round total, the amount still wrong and flagged", () => {
      const cases: [text: string, amount: number][] = [
        ['REFUND\nLatte ¥3,183\nBento ¥4,887\n(Refund -¥8,070)', 4887],
        ['REFUND\nTea -¥3,587\nLatte ¥4,638\n(¥8,225)', 4638],
        ['REFUND\nTea $7.20\nLatte $12.80\nTotal -$20.00', 12.8],
      ];
      for (const [text, amount] of cases) {
        expect(parseReceiptOcrText(text))
          .withContext(text)
          .toEqual(
            jasmine.objectContaining({
              amount,
              amountConfidence: 0.6,
              amountDemotion: 'tender',
              direction: 'debit',
              directionConfidence: 0.3,
            }),
          );
      }
    });

    it('asks about the type of a purchase whose cash is printed negative, the cost', () => {
      expect(parseReceiptOcrText('Shop\nTotal $43.10\nCash -$50.00\nChange $6.90')).toEqual(
        reading(43.1, 'debit', 0.3),
      );
      expect(parseReceiptOcrText('Shop\nTotal $43.10\nCash $50.00\nChange -$6.90')).toEqual(
        reading(43.1, 'debit', 0),
      );
    });

    it('reads the total before a round cash printed negative and its change after it, the total round or not, and asks about the type', () => {
      const cases: [text: string, amount: number][] = [
        ['Shop\nTotal $5.00\nCash -$20.00\nChange $15.00', 5],
        ['Shop\nTotal $4.00\nCash ($20.00)\nChange $16.00', 4],
        ['Laden\nSumme 5,00 EUR\nBar (20,00 EUR)\nRückgeld 15,00 EUR', 5],
      ];
      for (const [text, amount] of cases) {
        expect(parseReceiptOcrText(text))
          .withContext(text)
          .toEqual(
            jasmine.objectContaining({
              amount,
              amountConfidence: 0.6,
              amountDemotion: 'tender',
              direction: 'debit',
              directionConfidence: 0.3,
            }),
          );
      }
      expect(parseReceiptOcrText('REFUND\nTotal -$20.00\nVISA -$20.00')).toEqual(reading(20, 'credit', 0.5));
    });

    it('reads an item in place of a round refund total printed between two items that come to it, graded and asked about, the cost', () => {
      expect(parseReceiptOcrText('REFUND\nTea $5.00\nTotal -$20.00\nCake $15.00')).toEqual(
        jasmine.objectContaining({ amount: 5, amountConfidence: 0.6, direction: 'debit', directionConfidence: 0.3 }),
      );
    });

    it('reads the refund slip as the device returns it, and its tender line as a twin', () => {
      const slip =
        'HARBOUR SUPPLIES\n2026-09-28 14:32\nREFUND\nMooring rope 10m -$12.99\nSubtotal -$12.99\n' +
        'Tax 8% -$1.04\nTOTAL -$14.03\nReturned to card ending 4242';
      expect(parseReceiptOcrText(slip)).toEqual(
        jasmine.objectContaining({
          amount: 14.03,
          currency: 'USD',
          direction: 'credit',
          directionConfidence: 0.5,
        }),
      );
      expect(parseReceiptOcrText(`${slip}\nVISA $14.03`)).toEqual(reading(14.03, 'debit', 0.3));
    });

    it('reads the dollar refund slips as the device returns them, their labels first and their price column after, as with each price beside its label', () => {
      const labels = 'HARBOUR SUPPLIES\n2026-09-28 14:32\nREFUND\nMooring rope 10m\nSubtotal\nTax 8%\nTOTAL\nReturned to card ending 4242';
      const column = '-$12.99\n-$12.99\n-$1.04\n-$14.03';
      expect(parseReceiptOcrText(`${labels}\n${column}`)).toEqual(reading(14.03, 'credit', 0.5));
      expect(parseReceiptOcrText(`${labels}\nVISA $14.03\n${column}`)).toEqual(reading(14.03, 'debit', 0.3));
    });

    it('reads no credit when no amount was found', () => {
      expect(parseReceiptOcrText('Shop\nThanks for visiting')).toEqual(reading(0, 'debit', 0));
    });

    describe('what it leaves alone', () => {
      it('never reads a credit from a zero, so a "-0.00" change line stays a purchase', () => {
        expect(parseReceiptOcrText('Shop\nTotal $12.50\nChange -$0.00')).toEqual(
          reading(12.5, 'debit', 0),
        );
        expect(parseReceiptOcrText('Shop\nTotal -$0.00')).toEqual(reading(0, 'debit', 0));
      });

      it('reads no credit from a marked change line beside the cash tendered', () => {
        expect(parseReceiptOcrText('Shop\nTotal $481\nCash $500\nChange -$19')).toEqual(
          jasmine.objectContaining({
            amount: 481,
            amountConfidence: 0.6,
            direction: 'debit',
            directionConfidence: 0,
          }),
        );
      });

      it('folds nothing about the direction into the combined confidence', () => {
        const marked = parseReceiptOcrText('Shop\n2026-01-15\nTotal -¥1,200');
        const unmarked = parseReceiptOcrText('Shop\n2026-01-15\nTotal ¥1,200');
        expect(marked.confidence).toBe(unmarked.confidence);
        expect(marked.amountConfidence).toBe(unmarked.amountConfidence);
      });

      it('reads the Japanese and Korean receipts as the purchases they are', () => {
        const japanese = [
          'セブン-イレブン',
          '渋谷道玄坂二丁目店',
          '東京都渋谷区道玄坂2-10-12',
          'TEL 03-3461-8901',
          '2026年8月14日(金) 19:42',
          'おにぎり 鮭 ¥168',
          '緑茶 500ml ¥151',
          '肉まん ¥180',
          '小計 ¥499',
          '消費税(8%) ¥39',
          '合計 ¥538',
          '現金 ¥1,000',
          'お釣り ¥462',
          '登録番号 T7011001049267',
        ].join('\n');
        const korean = [
          '스타벅스커피 코리아',
          '강남대로점',
          '서울특별시 강남구 강남대로 390',
          'TEL 02-538-4100',
          '사업자번호 201-81-21515',
          '2026-08-11 08:23',
          '아메리카노 (T) 4,500',
          '카페라떼 (G) 5,900',
          '공급가액 9,455',
          '부가세 945',
          '합계 10,400',
          '신용카드 승인 10,400',
        ].join('\n');

        expect(parseReceiptOcrText(japanese)).toEqual(reading(538, 'debit', 0));
        expect(parseReceiptOcrText(korean)).toEqual(reading(10400, 'debit', 0));
        expect(parseReceiptOcrText('セブンイレブン\n2026年1月15日\n合計 1,280円')).toEqual(
          reading(1280, 'debit', 0),
        );
        expect(parseReceiptOcrText('스타벅스 강남점\n합계 ₩12,500\n카드결제 ₩12,500')).toEqual(
          reading(12500, 'debit', 0),
        );
      });

      it('reads the total of the Japanese receipt as the device returns it, its price column after its labels and each yen sign of that column a middle dot, graded under the bar', () => {
        const text = [
          'セブン-イレブン',
          '渋谷道玄坂二丁目店',
          '東京都渋谷区道玄坂2-10-12',
          'TEL 03-3461-8901',
          '2026年8月14日（金）19:42',
          'おにぎり鮭',
          '緑茶 500ml',
          '肉まん',
          '小計',
          '消費税（8%）',
          '合計',
          '現金 ¥1,000',
          'お釣り ¥462',
          '登録番号 T7011001049267',
          '·168',
          '·151',
          '·180',
          '·499',
          '·39',
          '·538',
        ].join('\n');
        expect(parseReceiptOcrText(text)).toEqual(
          jasmine.objectContaining({
            amount: 538,
            amountConfidence: 0.6,
            amountDemotion: 'tender',
            currency: 'JPY',
            direction: 'debit',
            directionConfidence: 0,
            dateConfidence: 0.9,
          }),
        );
      });

      it('takes a middle dot before a figure for a currency sign only where the cash less the change, printed after it, unmarked and in no label, is the largest figure one leads', () => {
        const cases: [text: string, amount: number][] = [
          ['店\n現金 ¥1,000\nお釣り ¥462\n·499\n·39', 1000],
          ['店\n現金 ¥1,000\nお釣り ¥462\n·538\n·740', 1000],
          ['店\n現金 ¥1,000\nお釣り ¥462\n··538', 1000],
          ['店\n現金 ¥1,000\nお釣り ¥462\n· 538', 1000],
          ['Shop\nTea $20.00\nTotal $20.00\nTax $8.00\n·12\n·3', 20],
          ['店\n内税 ¥72\n·908\n合計 ¥980', 980],
          ['店\n現金 ¥1,000\n割引 -¥462\n·538', 1000],
          ['店\n現金 ¥1,000\n(内税 ¥462)\n·538', 1000],
        ];
        for (const [text, amount] of cases) {
          expect(parseReceiptOcrText(text))
            .withContext(text)
            .toEqual(jasmine.objectContaining({ amount, amountConfidence: 0.8 }));
        }
      });

      it('reads one bulleted number of a warranty or a ride card as the total the same way, the cost', () => {
        for (const text of [
          'Shop\nTotal $20.00\nShipping $8.00\n·12 months warranty',
          'Shop\nGift card $20.00\nBalance $8.00\n·12 rides left',
        ]) {
          expect(parseReceiptOcrText(text))
            .withContext(text)
            .toEqual(jasmine.objectContaining({ amount: 12, amountConfidence: 0.6, amountDemotion: 'tender' }));
        }
      });

      it('keeps two numbers apart that an invisible direction mark alone parts', () => {
        expect(parseReceiptOcrText('קפה 12.00\u200E3\nסה"כ 36.00')).toEqual(
          jasmine.objectContaining({ amount: 36, amountConfidence: 0.5 }),
        );
      });

      it('reads a register number over a round total that it and the store number under it come to, a refund or a purchase, graded under the bar, the cost', () => {
        expect(parseReceiptOcrText('REFUND\nReg 4\nTotal -$20.00\nStore 16')).toEqual(
          jasmine.objectContaining({ amount: 4, amountConfidence: 0.6, amountDemotion: 'tender', directionConfidence: 0.3 }),
        );
        expect(parseReceiptOcrText('Shop\nItems 3\nTotal $5.00\nStamps 2')).toEqual(
          jasmine.objectContaining({ amount: 3, amountConfidence: 0.6, amountDemotion: 'tender', directionConfidence: 0 }),
        );
      });

      it('reads the points left under a taxed total that a redemption and the tax come to, and a tip over a bare total whose items are not printed, graded under the bar, the cost', () => {
        expect(
          parseReceiptOcrText('Shop\nTax $1.00\nTotal $21.00\nPoints -$2.00\nPoints left $20.00'),
        ).toEqual(jasmine.objectContaining({ amount: 20, amountConfidence: 0.6, amountDemotion: 'discount' }));
        expect(parseReceiptOcrText('Shop\nTip $4.00\nTotal (Tax $3.68) 46')).toEqual(
          jasmine.objectContaining({ amount: 4, amountConfidence: 0.6, amountDemotion: 'count' }),
        );
      });

      it('reads a bulleted number as the total where it and a figure printed after a round total come to it, graded under the bar, the cost', () => {
        expect(parseReceiptOcrText('Shop\nTotal $20.00\nTax $8.00\n·12\n·3')).toEqual(
          jasmine.objectContaining({ amount: 12, amountConfidence: 0.6, amountDemotion: 'tender' }),
        );
      });

      it("reads a size on a priced line as a copy of a refund's total, the known gap", () => {
        expect(parseReceiptOcrText('Shop\nMooring rope 10m -$10.00\nTOTAL -$10.00')).toEqual(
          reading(10, 'debit', 0.3),
        );
      });

      it('keeps a purchase twinned when its tender line prints the total negative', () => {
        expect(parseReceiptOcrText('Shop\nTotal ¥  480\nVISA -¥480')).toEqual(
          reading(480, 'debit', 0.3),
        );
        expect(parseReceiptOcrText('Shop\nTOTAL 14 Card -$14')).toEqual(reading(14, 'debit', 0.3));
      });

      it('asks about the type of a total in a print a purchase shares whose card line prints it negative, a purchase and a refund alike', () => {
        for (const text of [
          'Shop\nTotal (USD 64.79)\nVISA -64.79 USD',
          'Shop\nTotal ( $64.79 )\nCard -$64.79',
          'Laden\nSumme (64,79 EUR)\nEC-Karte -64,79 EUR',
          'ร้าน\nรวม-฿64.79\nบัตร -฿64.79',
          'חנות\nסה"כ-₪64.79\nכרטיס -₪64.79',
          'दुकान\nकुल-₹64.79\nकार्ड -₹64.79',
          'متجر\nالمجموع-$64.79\nبطاقة -$64.79',
          'REFUND\nTotal (64.79 USD)\nVISA -64.79 USD',
        ]) {
          expect(parseReceiptOcrText(text)).withContext(text).toEqual(reading(64.79, 'debit', 0.3));
        }
      });

      it("keeps a purchase twinned when a count of its total's value shares a line with money", () => {
        expect(parseReceiptOcrText('Shop\nCard -$14\nTOTAL 14 Tax $1.04')).toEqual(
          reading(14, 'debit', 0.3),
        );
      });

      it('reads no credit off a figure a larger count might have been the total in place of, the known gap', () => {
        const cases: [text: string, amount: number][] = [
          ['Shop\nTotal 12 Tax -$0.96', 0.96],
          ['店\n合計 1280 内税 ▲¥116\n内消費税等 ▲¥116', 116],
          ['Shop\nTotal 12, Coupon -$3.00\nYou saved -$3.00', 3],
          ['店\n合計 980円 値引 ▲¥100\n値引合計 ▲¥100', 100],
          ['店\n値引 ▲¥100 合計 980\n値引合計 ▲¥100', 100],
          ['Shop\nCoupon -$3.00\nTotal 12 Tax $0.96', 3],
          ['Shop\nTax $0.96 Total 12\nYou saved -$3.00', 3],
        ];
        for (const [text, amount] of cases) {
          expect(parseReceiptOcrText(text))
            .withContext(text)
            .toEqual(
              jasmine.objectContaining({
                amount,
                amountConfidence: 0.6,
                direction: 'debit',
                directionConfidence: 0.3,
              }),
            );
        }
      });

      it("reads a refund's credit off its total where the larger count stands before a price on another line", () => {
        expect(parseReceiptOcrText('REFUND\nItem 12 -$5.00\nTax -$0.40\nTotal -$5.40')).toEqual(
          reading(5.4, 'credit', 0.5),
        );
        expect(parseReceiptOcrText('REFUND\nPack of 12 -$10.00\nTotal -$10.00')).toEqual(
          reading(10, 'credit', 0.5),
        );
      });

      it("reads half of a time of the total's value as an unmarked copy of it", () => {
        expect(parseReceiptOcrText('Shop\nTotal 32\n14:32 Card -$32.00')).toEqual(
          reading(32, 'debit', 0.3),
        );
        expect(parseReceiptOcrText('REFUND\n2026-09-28 14:14 TOTAL -$14.00')).toEqual(
          reading(14, 'debit', 0.3),
        );
      });

      it("reads a count of a refund's own value on a priced line as a copy of its total, the known gap", () => {
        expect(parseReceiptOcrText('Shop\nPack of 12 -$12.00\nTotal -$12.00')).toEqual(
          reading(12, 'debit', 0.3),
        );
      });

      it('reads no mark from two spaces before the sign or against a parenthesis, the known gap', () => {
        const cases: [text: string, amount: number][] = [
          ['REFUND\nTotal (16,04  €)', 16.04],
          ['REFUND\nTotal (€  16,04)', 16.04],
          ['REFUND\nTotal (  16,04 €  )', 16.04],
          ['REFUND\nTotal (  16.04 EUR )', 16.04],
        ];
        for (const [text, amount] of cases) {
          expect(parseReceiptOcrText(text))
            .withContext(text)
            .toEqual(jasmine.objectContaining({ amount, amountConfidence: 0.8, direction: 'debit', directionConfidence: 0 }));
        }
      });

      it("keeps a currency's letters inside the parentheses a label, and asks about the type", () => {
        expect(parseReceiptOcrText('REFUND\nTotal (16,04 Euro)')).toEqual(reading(16.04, 'debit', 0.3));
        expect(parseReceiptOcrText('返品\n合計 (1,280円)')).toEqual(reading(1280, 'debit', 0.3));
        expect(parseReceiptOcrText('返品\n合計 (1,280 円)')).toEqual(reading(1280, 'debit', 0.3));
      });

      it('reads a reference joined by a dash to a Hebrew word as the total where the total is bare, the known gap', () => {
        expect(parseReceiptOcrText('חנות\nחשבון-55943\nסה"כ 980')).toEqual(
          jasmine.objectContaining({ amount: 55943, amountConfidence: 0.3, direction: 'debit', directionConfidence: 0 }),
        );
        expect(parseReceiptOcrText('חנות\nחשבון-55943\nסה"כ ₪980')).toEqual(reading(980, 'debit', 0));
      });

      it('asks about a lone price a dash joins to a Thai, Devanagari, Hebrew or Arabic item where no total is printed', () => {
        for (const text of ['ร้าน\nกาแฟ-฿45.00', 'दुकान\nचाय-₹45.00', 'חנות\nקפה-₪45.00', 'متجر\nشاي-$45.00']) {
          expect(parseReceiptOcrText(text)).withContext(text).toEqual(reading(45, 'debit', 0.3));
        }
      });

      it('reads a lone price a dash joins to a Han item as a credit where no total is printed, the known gap', () => {
        expect(parseReceiptOcrText('店\n緑茶-¥480')).toEqual(reading(480, 'credit', 0.5));
      });

      it('leaves a whole number glued to a word a count beside the price on its line: a size, the digits of a card, a queue number', () => {
        const cases: [text: string, amount: number][] = [
          ['חנות\nחלב-500 ₪12.00\nסה"כ ₪12.00', 12],
          ['ร้าน\nบัตร-1234 ฿45.00\nรวม ฿45.00', 45],
          ['ร้าน\nคิว-123 ฿45.00\nรวม ฿45.00', 45],
          ['दुकान\nदूध-500 45.00 ₹\nकुल 45.00 ₹', 45],
        ];
        for (const [text, amount] of cases) {
          expect(parseReceiptOcrText(text)).withContext(text).toEqual(reading(amount, 'debit', 0));
        }
      });

      it('reads a size glued to a Han word on a priced line as a credit, the known gap', () => {
        expect(parseReceiptOcrText('店\n卓-55 ¥12\n合計 ¥12')).toEqual(
          jasmine.objectContaining({ amount: 55, direction: 'credit' }),
        );
      });

      it('reads no refund and asks no question where a Hebrew prefix of one letter is joined to a figure by a hyphen', () => {
        const cases: [text: string, amount: number][] = [
          ['חנות\nסה"כ לתשלום ב-₪45.00', 45],
          ['חנות\nחלב ₪12.00\nלחם ₪9.00\nשולם ב-₪21.00', 21],
          ['חנות\nמבצע 2 ב-₪20.00', 20],
          ['חנות\nסה"כ ₪30.00\nמבצע 2 ב-₪10.00\nנטו ₪20.00', 30],
        ];
        for (const [text, amount] of cases) {
          expect(parseReceiptOcrText(text)).withContext(text).toEqual(reading(amount, 'debit', 0));
        }
      });

      it('keeps a refund whose total follows a Hebrew prefix of one letter a purchase, the known gap', () => {
        expect(parseReceiptOcrText('זיכוי\nסה"כ ב-₪45.00')).toEqual(reading(45, 'debit', 0));
      });

      it('takes no digit of a Thai, Devanagari or Persian number for the word a minus is glued to', () => {
        for (const text of ['ร้าน\n๑๒-500.00', 'दुकान\n१२-500.00', 'متجر\n۱۲-500.00']) {
          expect(parseReceiptOcrText(text)).withContext(text).toEqual(reading(500, 'debit', 0));
        }
      });

      it('reads a total a dash joins to its label with no sign under signed items, graded and asked about', () => {
        for (const text of ['ร้าน\nกาแฟ ฿45.00\nเค้ก ฿55.00\nรวม-100.00', 'คืนเงิน\nกาแฟ ฿45.00\nเค้ก ฿55.00\nรวม-100.00']) {
          expect(parseReceiptOcrText(text))
            .withContext(text)
            .toEqual(
              jasmine.objectContaining({
                amount: 100,
                amountConfidence: 0.6,
                amountDemotion: 'unmarked',
                direction: 'debit',
                directionConfidence: 0.3,
              }),
            );
        }
      });

      it('asks about the type where a larger total a dash joins to its label is passed over for a figure beside a sign, a refund and a purchase alike', () => {
        for (const text of ['คืนเงิน\nภาษี ฿5.67\nรวม-56.72', 'ร้าน\nภาษี ฿5.67\nรวม-56.72', 'זיכוי\nמע"מ ₪5.67\nסה"כ-56.72']) {
          expect(parseReceiptOcrText(text))
            .withContext(text)
            .toEqual(
              jasmine.objectContaining({
                amount: 5.67,
                amountConfidence: 0.6,
                amountDemotion: 'unmarked',
                direction: 'debit',
                directionConfidence: 0.3,
              }),
            );
        }
        expect(parseReceiptOcrText('ร้าน\nภาษี ฿5.67\nรวม 56.72').directionConfidence).toBe(0);
      });

      it('reads the total before a round cash a dash joins to its label, and asks about the type', () => {
        expect(parseReceiptOcrText('ร้าน\nรวม ฿80.00\nเงินสด-฿500.00\nเงินทอน ฿420.00')).toEqual(
          jasmine.objectContaining({ amount: 80, amountConfidence: 0.6, amountDemotion: 'tender', direction: 'debit', directionConfidence: 0.3 }),
        );
      });

      it('reads the net under a tax printed in parentheses with a code or a space, or joined to its label by a dash, graded under the bar, the cost', () => {
        const cases: [text: string, amount: number][] = [
          ['Laden\nSumme 16,04 EUR\nMwSt (2,56 EUR)\nNetto 13,48 EUR', 13.48],
          ['Shop\nTotal $16.04\nVAT ( $2.56 )\nNet $13.48', 13.48],
          ['ร้าน\nรวม ฿107.00\nภาษี-฿7.00\nก่อนภาษี ฿100.00', 100],
        ];
        for (const [text, amount] of cases) {
          expect(parseReceiptOcrText(text))
            .withContext(text)
            .toEqual(jasmine.objectContaining({ amount, amountConfidence: 0.6, amountDemotion: 'discount', direction: 'debit' }));
        }
      });

      it("reads a regular price in parentheses with the receipt's code that outranks the total as the total, its type asked about, the known gap", () => {
        expect(parseReceiptOcrText('Laden\nSumme 12,50 EUR\nStatt (15,00 EUR)')).toEqual(reading(15, 'debit', 0.3));
      });

      it("reads no credit from a minus printed before the receipt's currency code, the known gap", () => {
        expect(parseReceiptOcrText('REFUND\nTotal -EUR 16.04')).toEqual(reading(16.04, 'debit', 0));
        expect(parseReceiptOcrText('REFUND\nTotal EUR -16.04')).toEqual(reading(16.04, 'credit', 0.5));
      });

      it('reads a figure grouped with a plain space outside parentheses as its last groups, the known gap', () => {
        expect(parseReceiptOcrText('REFUND\nTotal -1 234,56 €')).toEqual(reading(234.56, 'debit', 0));
      });

      it('reads no credit from a minus glued to a katakana label, the known gap, since a long-vowel mark comes back as the same hyphen', () => {
        expect(parseReceiptOcrText('返品\nトータル-¥500')).toEqual(reading(500, 'debit', 0));
        expect(parseReceiptOcrText('店\nコーヒ-¥480')).toEqual(reading(480, 'debit', 0));
      });

      it('reads no credit from a minus glued to a hiragana label, the known gap, since a long-vowel mark comes back as the same hyphen', () => {
        expect(parseReceiptOcrText('返品\nごうけい-¥500')).toEqual(reading(500, 'debit', 0));
        expect(parseReceiptOcrText('店\nこーひ-¥480')).toEqual(reading(480, 'debit', 0));
      });

      it('reads no credit from parentheses whose sign wrapped onto the line after or before the figure, the known gap', () => {
        for (const text of ['REFUND\nTotal (16,04\n€)', 'REFUND\nTotal (€\n16,04)']) {
          expect(parseReceiptOcrText(text))
            .withContext(text)
            .toEqual(jasmine.objectContaining({ amount: 16.04, amountConfidence: 0.5, direction: 'debit', directionConfidence: 0 }));
        }
      });

      it('reads the item, flagged, where a word that is also a currency code is split with its sign from its figure, the known gap', () => {
        expect(parseReceiptOcrText('Shop\nItem\n$5.00\nTotal (ALL$\n15.00)')).toEqual(
          jasmine.objectContaining({ amount: 5, amountConfidence: 0.6, amountDemotion: 'unmarked', direction: 'debit', directionConfidence: 0 }),
        );
      });

      it('reads a lone parenthesised figure as a credit, the known gap', () => {
        expect(parseReceiptOcrText('店\n合計 ¥1,180\n(¥1,280)')).toEqual(
          reading(1280, 'credit', 0.5),
        );
      });

      it("reads a refund slip's lone parenthesised total as a credit", () => {
        expect(parseReceiptOcrText('REFUND\nJacket $59.99\nTax $4.80\n($64.79)')).toEqual(
          reading(64.79, 'credit', 0.5),
        );
        expect(parseReceiptOcrText('返品\nジャケット ¥5,980\n消費税 ¥598\n(¥6,578)')).toEqual(
          reading(6578, 'credit', 0.5),
        );
      });

      it('reads a labelled figure in parentheses that outranks the total as a credit, the known gap', () => {
        expect(parseReceiptOcrText('Shop\nTotal $59.99\nWas ($79.99)')).toEqual(
          reading(79.99, 'credit', 0.5),
        );
      });

      it('reads a points line in parentheses as a credit on a receipt that prints no currency sign, the known gap', () => {
        expect(parseReceiptOcrText('Shop\nTotal 980\nPoints (1,250)')).toEqual(
          reading(1250, 'credit', 0.5),
        );
        expect(parseReceiptOcrText('Shop\nTotal $12.50\nPoints (1,250)')).toEqual(
          reading(12.5, 'debit', 0),
        );
        expect(parseReceiptOcrText('Shop\nTotal ¥980\nPoints (1,250)')).toEqual(
          reading(980, 'debit', 0),
        );
      });
    });
  });
});
