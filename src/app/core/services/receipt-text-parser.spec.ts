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
      // A whole number printed bare beside a figure printed as money is a
      // count, a size or a code, not the line's money (ADR 0186). Where one
      // is larger than the figure read, it might have been the total, so the
      // reading lands under the bar.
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
        // A pin. A sign spaced alike from two bare figures touches both
        // (Summe 12 € 3 Artikel, Total 2 $ 8), and an aside prices nothing.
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
        // On its own line the sign of Item 24 $ 5 touches both figures alike.
        // The total below prints the 5 again beside a sign, so the 5 is the
        // price and the 24 a count, which a price printed again stands down.
        for (const text of ['Shop\nItem 24 $ 5\nTotal $ 5', 'Shop\nItem 24 $ 5\nTotal $5', 'Shop\nItem 24 $ 5\nTotal 5.00 $']) {
          const result = parseReceiptOcrText(text);
          expect(result).withContext(text).toEqual(read(5, 0.8));
          expect('amountDemotion' in result).withContext(text).toBeFalse();
        }
        // Two lines that each share a sign settle nothing for each other, and
        // the total is still the largest figure.
        expect(parseReceiptOcrText('Shop\nItem 2 $ 5\nItem 2 $ 3\nTotal $ 8')).toEqual(read(8, 0.8));
      });

      it('reads the larger of two bare figures a sign is spaced between where neither is printed again, the known gap', () => {
        // A receipt of one priced line gives nothing to settle the sign by,
        // and split into a label and a figure the line shares no sign at all.
        expect(parseReceiptOcrText('Shop\nItem 24 $ 5')).toEqual(read(24, 0.8));
        expect(parseReceiptOcrText('Shop\nItem 24 $\n5\nTotal $\n5')).toEqual(read(24, 0.8));
      });

      it("reads the figure a sign or the receipt's code touches as the money, and the bare one beside it as a count", () => {
        // A pin. A sign spaced alike from two figures touches the one written
        // like money (2,10 € 3), and the receipt's code touches the figure it
        // is printed against, after it or before it.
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
        // A pin, and a flagged cost. The rate's figure is a bare whole number
        // beside money, larger than the total and on another line, so the total
        // read right is flagged; excusing a rate from might-be-total would lift
        // these to 0.8, and the next case's wrong readings with them.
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
        // A pin: the rate is the only rival such a reading has, so a rule that
        // excused a rate from might-be-total would read these at 0.8.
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
        // A pin: grading every pick a count outranks would flag this one.
        expect(parseReceiptOcrText('Shop\nPack of 24 $5.00\nTotal $5.00')).toEqual(read(5, 0.8));
      });

      it('reads a total printed bare beside a smaller figure as that figure, graded under the bar, the known gap', () => {
        // The larger figure stands where a total does: a word of its own
        // follows it, past a space, a run of marks, a percent figure or the
        // letters of its currency, or it is printed after the line's money. So
        // it might be the total even where the smaller is printed again.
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
        // Typography cannot tell Total 12 $0.96 from Pack 12 $0.96, and only
        // marks or a percent figure between the figures count as nothing
        // (Total 12 = $0.96). Where the smaller figure, or the
        // one read, is printed again, the count rule stands down, as it must
        // for Pack of 24 $5.00 over Total $5.00.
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
        // A subtotal and its tax make the total; a price and another price do
        // not make the count of what one of them buys. So the 12 the subtotal
        // and the tax add up to might be the total, though the subtotal is
        // printed twice and the 12 stands where a price's count does.
        expect(parseReceiptOcrText('Shop\nItem $11.04\nSubtotal $11.04\nTotal 12 $0.96')).toEqual(
          jasmine.objectContaining({ amount: 11.04, amountConfidence: 0.6, amountDemotion: 'count' }),
        );
        // A pin: a count nothing adds up to still stands down before a price
        // printed again.
        expect(parseReceiptOcrText('Shop\nPack 12 $0.96\nTotal $0.96')).toEqual(read(0.96, 0.8));
        expect(parseReceiptOcrText('Shop\nPack of 24 $5.00\nTotal $5.00')).toEqual(read(5, 0.8));
        expect(parseReceiptOcrText('Shop\nItem 3 $2.00\nTotal $5.00')).toEqual(read(5, 0.8));
        // Nor does a price and the total that repeats it: twice 6.00 is the
        // 12 of a dozen only by chance.
        expect(parseReceiptOcrText('Shop\nItem 12 $6.00\nTotal $6.00')).toEqual(read(6, 0.8));
      });

      it('flags a right total where a count on a priced line happens to be the total plus that price, the known gap', () => {
        expect(parseReceiptOcrText('Shop\nItem 13 $1.00\nTotal $12.00\nCard $12.00')).toEqual(
          jasmine.objectContaining({ amount: 12, amountConfidence: 0.6, amountDemotion: 'count' }),
        );
      });

      it('pairs a total or a change printed bare with the cash it was change for', () => {
        // A pin: a count on the pick's own line, or one standing where a total
        // does (a word of its own after it, or the line's money before it),
        // stands in the tendered pair as either figure. A count of what a
        // price buys, on another line, never does.
        const cases: [text: string, amount: number, amountConfidence: number][] = [
          ['店\n合計 538 お預り ¥1,000 お釣り ¥462', 538, 0.6],
          // On the pick's own line with no word after it.
          ['店\n合計 538 ¥1,000 ¥462', 538, 0.6],
          ['Shop\nTotal 12 Tax $0.96\nCash $20.00\nChange $8.00', 12, 0.6],
          ['Shop\nTax $0.96 Total 12\nCash $20.00\nChange $8.00', 12, 0.6],
          ['店\n合計 538 内税 ¥39\nお預り ¥1,000\nお釣り ¥462', 538, 0.6],
          ['Shop\nTotal $12.00\nCash $20.00 Change 8', 12, 0.6],
          // With no word after it and its line's money after it, the count
          // stands where a price's count does, and still pairs with the
          // change printed after the cash.
          ['Shop\nTotal 12 $0.96\nCash $20.00\nChange $8.00', 12, 0.6],
          ['Shop\nItem 2 $3.00\nTotal $5.00', 5, 0.8],
          ['Shop\nItem 3 $2.00\nTotal $5.00', 5, 0.8],
        ];
        for (const [text, amount, amountConfidence] of cases) {
          expect(parseReceiptOcrText(text)).withContext(text).toEqual(read(amount, amountConfidence));
        }
      });

      it('pairs a total or a change that prints no currency mark with the cash that stands between the two', () => {
        // No pair beside a sign adds up to the cash, so the figures the
        // receipt does not mark as money are tried: one of them and one beside
        // a mark, the cash printed between them, and the one before the cash
        // is the total.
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
        // A table or an order number printed above the total, with a tip
        // under it that happens to make up the difference, is the same print
        // as a bare total over its cash and change.
        expect(parseReceiptOcrText('Shop\nTable 12\nTotal $20.00\nTip $8.00')).toEqual(
          jasmine.objectContaining({ amount: 12, amountConfidence: 0.6, amountDemotion: 'tender' }),
        );
      });

      it('reads the cash where neither the total nor the change is beside a currency mark of its own, the known gap', () => {
        // The count is the total and the change is bare: no figure beside a
        // sign stands in the pair, so nothing adds up to the cash.
        expect(parseReceiptOcrText('Shop\nTotal 12 $0.96\nCash $20.00\nChange 8')).toEqual(read(20, 0.8));
      });

      it('reads the total its sign is glued to, and the date printed after it on its line', () => {
        // A date never starts at a figure its sign is glued to, so the total's
        // own figure starts no run and the date after it is read whole.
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
        // With a space or a code between the sign and the total, the total's
        // own figure starts a run (12.50 01). The reader starts again inside
        // it and reads the date written whole, which used to be left bare
        // beside the money as counts, one larger than the total.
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
        // A time's figure of the total's value is still a copy of it, unmarked.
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
        // The item or the subtotal above the discount is the largest figure
        // beside a currency mark. Less the figure printed negative after it,
        // it leaves another figure printed after it, and that one is the
        // total: read, and flagged, since a sum moved the reading.
        const cases: [text: string, amount: number][] = [
          ['Shop\nItem 1 $3.00\nCoupon -$1.00\nTotal $2.00', 2],
          ['Shop\nItem $3.00\nCoupon -$1.00\nTotal $2.00', 2],
          ['Shop\nItem 1 $3.00\nDiscount ($1.00)\nTotal $2.00', 2],
          ['Shop\nItem 1 $25.00\nGift card -$10.00\nTotal $15.00', 15],
          ['Shop\nItem $7.49\nDeposit -$2.00\nTotal $5.49', 5.49],
          ['Shop\nItem $7.49\nPoints -$1.25\nTotal $6.24', 6.24],
          ['Laden\nBrot 3,49 €\nRabatt -0,50 €\nSumme 2,99 €', 2.99],
          // The subtotal above the discount, and the card line repeating the total.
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
          // 5.30 - 1.00 + 0.34
          ['Shop\nMilk $3.20\nBread $2.10\nSubtotal $5.30\nCoupon -$1.00\nTax $0.34\nTotal $4.64', 4.64],
          // 4.80 - 1.50 + 1.10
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
          // The tax outweighs the coupon, so the total is the largest figure.
          ['Shop\nMilk $3.20\nBread $2.10\nSubtotal $5.30\nCoupon -$0.20\nTax $0.42\nTotal $5.52', 5.52],
        ];
        for (const [text, amount] of cases) {
          const result = parseReceiptOcrText(text);
          expect(result).withContext(text).toEqual(read(amount, 0.8));
          expect('amountDemotion' in result).withContext(text).toBeFalse();
        }
      });

      it('takes a figure printed negative for a discount only where it is printed after the larger figure', () => {
        // A refund's total printed negative above its cash is no discount on
        // the cash: 20 less 15 leaves the 5 of the change, and is not read.
        expect(parseReceiptOcrText('REFUND\nTotal -$15.00\nCash $20.00\nChange $5.00')).toEqual(read(20, 0.8));
      });

      it('reads the item where the saving prints no mark of its own, or the larger item is not the first, the known gap', () => {
        // No label is read (ADR 0008), so a saving printed as a plain figure
        // is one more priced line. And the sum starts at the largest figure:
        // with a smaller item printed before it, nothing printed after it
        // makes up the total.
        const cases: [text: string, amount: number][] = [
          ['Shop\nItem 1 $3.00\nYou saved $1.00\nTotal $2.00', 3],
          ['Shop\nBread $1.10\nMilk $4.80\nCoupon -$1.50\nTotal $4.40', 4.8],
        ];
        for (const [text, amount] of cases) {
          expect(parseReceiptOcrText(text)).withContext(text).toEqual(read(amount, 0.8));
        }
      });

      it('reads a saving larger than the total as the total, a refund where it is printed negative, the known gap', () => {
        // Nothing is left for the sum to find: the saving is the largest
        // figure, and no label says it is one.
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
      // 円 is a word, not a currency sign, and the parser no longer carries a
      // word list for any language — an unreadable currency has to say so.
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
      // Nothing has been bought tomorrow yet, so a number that only looks like
      // a date must not become one.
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
      // Month names were the parser's last language table; the model reads
      // those now, and the parser says it did not.
      const result = parseReceiptOcrText('Shop\nJanuary 15, 2026\nTotal: $5');
      expect(result.date.getFullYear()).toBe(new Date().getFullYear());
      expect(result.confidence).toBeLessThan(0.7);
    });

    describe('beside a price', () => {
      // A date is read from figures printed together on one line, and never
      // through a currency sign (ADR 0186).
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
        // The issue's third reading, a pin: a printed date is read first.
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
        // Alone, the code is a count larger than the price, so the price is
        // read under the bar.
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
        // The gate (ADR 0145): 72 prices, each under six counts in three
        // layouts, three codes in two, and a dated total: 1,800 readings.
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
              // A count of the refund's own value copies its total: the
              // known gap below.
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
        // A currency sign parts two figures only where it stands between them.
        // With no sign, or one after the price, the count and the price read as
        // a date in the year of the price's cents, graded under the bar, and
        // drop out of the amount hunt, as on 26.10.180.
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
        // A pin, OCR's spacing included: a space either side of a mark, a mark
        // other than the one between the day and the month, and an apostrophe
        // before the year.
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
        // A pin: a date may follow such a mark where no digit stands before it.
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

      it('reads a four-digit code before a price with no sign as a date, the known gap', () => {
        const result = parseReceiptOcrText('Shop\nRef 2025 1.10\nTotal 1.10');
        expect(result.dateConfidence).toBe(0.9);
        expect(result.date.getFullYear()).toBe(2025);
      });

      it('reads a date written whole whose year OCR wrapped onto the next line', () => {
        const alone = 'Shop\n15/01/\n2026';
        expect(parseReceiptOcrText(alone).dateConfidence).toBe(0.9);
        expect(dated(alone)).toEqual([2026, 1, 15]);
        // The day and month, written like money, used to outrank the total: on
        // a slip that prints no currency mark the refund read as a purchase.
        // A year left on a line with a currency code outranked it too.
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
          // 24.50 runs on as a figure: it is a price, not the year 24.
          ['Shop\nItem 13.01.\n24.50\nTotal 24.50', 24.5],
          // A minus that starts the next line marks its figure, not the date.
          ['Shop\nItem 12.01\n-24.00\nTotal -24.00', 24],
          // No mark beside the break: 28.09 over 26 is two lines, the known gap
          // the battery records for a split line (C149).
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
        const time = parseReceiptOcrText('Shop\n10:15:26 01/15/2026\nTotal $5');
        expect(time.dateConfidence).toBe(0.5);
        expect([time.date.getFullYear(), time.date.getMonth() + 1, time.date.getDate()]).toEqual([
          2026, 10, 15,
        ]);
      });

      it("starts no date inside a price's cents, nor at a price its sign is glued to", () => {
        // The 01 that ends $145.01 is cents, not a day: the date is 01 01 24.
        const text = 'Shop\nTotal $145.01 01 01 24';
        expect(parseReceiptOcrText(text)).toEqual(
          jasmine.objectContaining({ amount: 145.01, amountConfidence: 0.8, dateConfidence: 0.3 }),
        );
        expect(dated(text)).toEqual([2024, 1, 1]);
        // Nor at a figure its sign is glued to: 38.01 01 is no run.
        const glued = 'Shop\nTotal $38.01 01 01 24';
        expect(parseReceiptOcrText(glued)).toEqual(
          jasmine.objectContaining({ amount: 38.01, amountConfidence: 0.8, dateConfidence: 0.3 }),
        );
        expect(dated(glued)).toEqual([2024, 1, 1]);
        // Where the sign stands apart, the price's own figure starts a run
        // that cannot be a date; the reader starts again inside it, and the
        // date printed after the price is read.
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
        // A pin: only a sign glued to the figure after it bars a date from
        // starting there. One printed after the price, with a space or a line
        // break before the date, does not, and barring a sign a space follows
        // as well would lose these dates.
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
        // A sign spaced from the price, or a code before it, leaves the
        // price's own figure free to start a run (27.01 12, 5.15 01, 3 1/13).
        // The date written whole starts inside that run and is the one read,
        // so the price, or its cents, stays in the amount hunt.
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
        // No date is printed here. A unit price's cents and the line total's
        // whole part (5,10 10,20 €) made a run that read as a date and cut
        // the line total in two. A figure a sign touches is no part of a date,
        // so the run is turned down, on a purchase and on its refund.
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
        // 27.01 01 is a run a date could be made of, and the price is the
        // figure the sign touches: the date is the three numbers after it.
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

      it('reads a run that holds a whole price before its sign as a date, and loses that price, the known gap', () => {
        // A count before the total and the total, (2) 12,10 €, make a run that
        // holds the price whole, before the sign after it. Barring that run
        // too reads an item above a discount that only such a run kept out of
        // the amount hunt (ADR 0189), so it stands.
        expect(parseReceiptOcrText('Shop\nItem 1 $10.00\nKaffee €2,10\nSumme (2) 12,10 €')).toEqual(
          jasmine.objectContaining({ amount: 10, amountConfidence: 0.8 }),
        );
      });

      it("twins the direction off a payment line where the total's sign is glued to it, as 26.10.180 does", () => {
        // No run starts at the total's own figure, so the total and the
        // payment line's copy of it disagree, and both are twinned at 0.3.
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
        // The run 27.01 01 used to take the total's own figure into a date,
        // so the payment line's copy decided the direction alone: a refund
        // whose card line prints the total unmarked was filed as a purchase
        // graded 0, and a sale whose card line prints it negative as a
        // refund. The date written whole is read now, the total stays in the
        // hunt, and the two copies disagree.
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
        // The run 13 24.07 makes no date, and the reader starts again just
        // after its first number, where 24.07.24 begins. It used to go on from
        // where the run ended, and the date stood as one figure written like
        // money, larger than the total.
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
        // The 8 of 8円 and the day and month after it make a date as well
        // (27 August 2007); the date is the one printed whole, on one mark.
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
        // A date never starts inside a figure, but cents carry on in the mark
        // that joined them: a date written whole on a mark of its own, after
        // the mark that glues it to a code (4711.13/01/25), is a date. The
        // code used to stand with the day for its cents and outrank the
        // total, and on a slip that prints no currency mark the refund read
        // as a purchase.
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
        // 1.234,56 is one figure, and so is a price OCR glued a date to: the
        // sign touches all of it, and a price is no part of a date.
        expect(parseReceiptOcrText('Shop\nTotal 1.234,56 €')).toEqual(
          jasmine.objectContaining({ amount: 1234.56, amountConfidence: 0.8, dateConfidence: 0 }),
        );
        expect(parseReceiptOcrText('Shop\nTotal $12.50.01/15/26').dateConfidence).toBe(0);
      });

      it('reads no figure of money out of a second date the receipt writes whole', () => {
        // The date after the total used to leave its numbers beside the money
        // as counts, one larger than the total, which was flagged for it.
        const dated = parseReceiptOcrText('Shop\n2026-09-28\nTotal $5.15 01/15/26');
        expect(dated).toEqual(jasmine.objectContaining({ amount: 5.15, amountConfidence: 0.8, dateConfidence: 0.9 }));
        expect(dated.amountDemotion).toBeUndefined();
        // On a slip that prints no currency mark, the year of the second date
        // was the largest number left, and the refund read as a purchase.
        expect(parseReceiptOcrText('REFUND\nLatte 4 -40원 08/01/26\nTotal -160원\n01/28/2026')).toEqual(
          jasmine.objectContaining({ amount: 160, direction: 'credit', directionConfidence: 0.5 }),
        );
      });

      it('reads no date glued after a currency sign, and reads a day-first one as one figure of money, the known gap', () => {
        // A date never starts at a figure its sign is glued to, so a date
        // printed glued after a sign is not read. Day first with dots, its
        // groups read as one figure written like money, at 0.8; with slashes,
        // as counts beside the money, under the bar. 26.10.180 read both
        // dates, and the total.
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
        // The future-date guard decides this reading, so the clock is held on
        // the day it was taken: from 22 January 2027, 23.01.27 read day first
        // is no longer a date to turn down.
        beforeEach(() => {
          jasmine.clock().install();
          jasmine.clock().mockDate(new Date(2026, 9, 30));
        });

        afterEach(() => {
          jasmine.clock().uninstall();
        });

        it('reads a two-digit-year date printed year first where day first it would lie ahead', () => {
          // Read day first, 23.01.27 is a date in 2027, which nothing is dated
          // yet. Its three groups used to be left as one figure written like
          // money, larger than the total; they are read year first now, graded
          // as the guess it is.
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
          // 26.10.15 is a day that has been, read day first: nothing says the
          // receipt meant 15 October 2026, and the grade stays under the bar.
          const older = 'Market\n26.10.15 JPY\nお茶 ¥150\n弁当 ¥480\n合計 ¥630';
          expect(parseReceiptOcrText(older)).toEqual(
            jasmine.objectContaining({ amount: 630, amountConfidence: 0.8, dateConfidence: 0.5 }),
          );
          expect(dated(older)).toEqual([2015, 10, 26]);
        });

        it('reads a date that lies ahead in one order of day and month in the other', () => {
          // 11/08/26 is 8 November 2026 month first, nine days ahead, and
          // 11 August day first; 08/11/26 is the reverse.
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
        // The marked figures outrank a total written like money on a line
        // with no mark, so the largest of them used to be read at 0.8: the
        // subtotal, an item or the tax. Where one of them and one more figure
        // of money add up to the unmarked one, it is read, under the bar.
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
        // 45.00 is no sum of what the receipt marks as money, so the item is
        // still read, and the reviewer is asked: on a purchase, on its refund,
        // with the date leading the total's line or without it.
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
        // The rate is a count larger than the item, so the reading is graded
        // as a count's; the sum moves it to the total all the same.
        expect(parseReceiptOcrText('Diner\nFood $12.00\nTip 18% $2.16\nTotal 14.16')).toEqual(
          jasmine.objectContaining({ amount: 14.16, amountConfidence: 0.6, amountDemotion: 'count' }),
        );
      });

      it('keeps a total the receipt marks at its own grade where nothing larger is printed without a mark', () => {
        const cases: [text: string, amount: number][] = [
          ['Shop\nEggs $10.86\nTax $0.87\nTotal $11.73', 11.73],
          // A balance in accounting parentheses carries a mark the total does not.
          ['Shop\nTotal $12.50\nPoints (1,847.00)', 12.5],
          // A short group in its middle: a date or a code, not money.
          ['Shop\nTotal $5.00\nLot 13.01.31', 5],
          // A round figure between a marked total and its change is the cash.
          ['Shop\nTotal $49.03\nCash 50.00\nChange $0.97', 49.03],
        ];
        for (const [text, amount] of cases) {
          const result = parseReceiptOcrText(text);
          expect(result).withContext(text).toEqual(jasmine.objectContaining({ amount, amountConfidence: 0.8 }));
          expect(result.amountDemotion).withContext(text).toBeUndefined();
        }
      });

      it('asks about a right total over a larger balance printed with no mark, the cost of the rule', () => {
        // Nothing in the print tells a points balance from a total printed
        // bare, so the total is kept and the reviewer is asked. A balance
        // that happens to be the total and an item added up is read: the
        // sum cannot tell it from a total either.
        expect(parseReceiptOcrText('Shop\nTotal $12.50\nPoints balance 1,847')).toEqual(
          jasmine.objectContaining({ amount: 12.5, amountConfidence: 0.6, amountDemotion: 'unmarked' }),
        );
        expect(parseReceiptOcrText('Shop\nBento $77.57\nMilk $89.96\nTotal $167.53\nCard balance 245.10')).toEqual(
          jasmine.objectContaining({ amount: 245.1, amountConfidence: 0.6, amountDemotion: 'unmarked' }),
        );
      });

      it('moves no reading to an unmarked figure on a receipt that prints the pick negative', () => {
        // A refund's total is not read apart on a sum: the pick stays, asked about.
        expect(parseReceiptOcrText('REFUND\nEggs -$10.86\nTax -$0.87\nTotal -11.73')).toEqual(
          jasmine.objectContaining({ amount: 10.86, amountConfidence: 0.6, amountDemotion: 'unmarked' }),
        );
      });

      it('reads a total printed as a bare whole number over its tax as the tax, the known gap', () => {
        // A whole number with no mark looks the same as a store or receipt
        // number, so the rule for a figure written like money leaves it.
        expect(parseReceiptOcrText('店\n合計 3点 980\n内税 ¥72')).toEqual(
          jasmine.objectContaining({ amount: 72, amountConfidence: 0.8 }),
        );
      });

      it('reads a bare figure on a line whose only money is a labelled aside as money, the known gap', () => {
        // An aside prices nothing, so a whole number beside it is the line's
        // money (ADR 0186): here a points balance. 26.10.180 read the tax rate
        // and the aside's figure as a date through the euro sign.
        expect(parseReceiptOcrText('Shop\nSumme 184,73 EUR\n(IVA 5% €9,24) Points 1847')).toEqual(
          jasmine.objectContaining({ amount: 1847, amountConfidence: 0.8 }),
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

      // 03/04/2026: both parts are <= 12, so the day/month order is
      // ambiguous and the reading is scaled down for it (0.9 tier × 0.6).
      expect(parseReceiptOcrText('Shop\n03/04/2026\nTotal: $5').dateConfidence).toBe(0.54);

      // Nothing has been bought tomorrow yet, so a future date is rejected
      // the same as no date at all.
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
      expect(r.amountConfidence).toBe(0.6); // 0.8 tier × 0.75
    });

    it('should keep the largest figure when it is not round like tendered cash', () => {
      const r = parseReceiptOcrText('Shop\n$100\n$8\n$108');
      expect(r.amount).toBe(108);
      expect(r.amountConfidence).toBe(0.8);
    });

    it('should keep a round total when the smaller candidate pair member is round too', () => {
      // 100 + 5 = 105 could be subtotal+tax→total; x=100 is itself tender-shaped, so stand down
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
      // {450, 50, 500}: a taxed total is indistinguishable from a tendered note
      const r = parseReceiptOcrText('Shop\n$450\n$50\n$500');
      expect(r.amount).toBe(500);
      expect(r.amountConfidence).toBe(0.8);
    });

    it('reads cash over a round total as cash where the total is printed before it and the change after', () => {
      // 15 + 5 = 20 is as much a subtotal and its tax as a total and its
      // change. Where the two are printed settles it: the pick stands between
      // a total and the change it was given for.
      const cases: [string, number][] = [
        ['Shop\nTotal $15.00\nCash $20.00\nChange $5.00', 15],
        ['Laden\nSumme 5,00 €\nBar 10,00 €\nRückgeld 5,00 €', 5],
        ['店\n弁当 ¥980\n合計 ¥980\nお預り ¥1,000\nお釣り ¥20', 980],
        // The change is the larger of the two here, and the total is still
        // the one printed before the cash.
        ['店\nコーヒー 2 ¥360\n合計 2点 ¥360\nお預り ¥1,000\nお釣り ¥640', 360],
        // A coupon above the total makes a second pair, 3 + 2: the larger x
        // is the change, and the total is the one before the cash.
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
      // An item of the change's amount makes a pair printed wholly before the
      // cash, which is what a subtotal and its tax look like; and with the
      // cash printed first, both the total and the change follow it.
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
      // The identity filter removes only one instance of the largest figure,
      // so the duplicated 481s survive as pair candidates and the printed
      // total still wins over the tendered cash.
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

    it('names the first rule that moved the reading: an aside, then a count, then the cash tendered, then a discount, then a missing mark', () => {
      // A pin: passing an aside outranks a count that might have been the
      // total, and both outrank the cash-tendered sum, so a model that agrees
      // with such a reading keeps the parser's grade on the device lane. Naming
      // the cash tendered first, or the count before the aside, relabels these.
      // A discount is looked for only where no cash was tendered, and a count
      // larger than the total it leaves still names the reading.
      const cases: [text: string, amount: number, amountDemotion: string][] = [
        ['Shop\nItem $3.00\nCoupon -$1.00\nTotal $2.00', 2, 'discount'],
        // A larger figure with no mark names the reading only where no rule
        // above it did: the discount's and the cash's figures stand.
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
    // A figure inside parentheses that hold a word as well, (Reg $15.00), is
    // a regular price, a balance or a saving printed beside the total, never
    // the total while its tier holds a figure printed on its own (ADR 0186).
    // Passing it, or keeping it for want of anything else while a weaker tier
    // holds a figure printed on its own, lands under the bar.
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
      // A refund slip that prints its total as a labelled aside marks no
      // figure read, so it reads as a purchase. Labelled parentheses around a
      // refund's total and around a regular price are the same print, so the
      // type is sent to the reviewer, where it used to carry no flag: with
      // items above the total, with the total alone, and with the currency
      // written in letters.
      expect(parseReceiptOcrText('REFUND\nJacket $59.99\nTax $4.80\n(Total $64.79)')).toEqual(
        graded(59.99, 0.6, 'debit', 0.3),
      );
      expect(parseReceiptOcrText('REFUND\n(Total $64.79)')).toEqual(graded(64.79, 0.8, 'debit', 0.3));
      expect(parseReceiptOcrText('返品\nジャケット 5,980円\n消費税 598円\n(6,578円)')).toEqual(
        graded(5980, 0.38, 'debit', 0.3),
      );
    });

    it('asks about the type where the figure read is printed again as a labelled aside', () => {
      // One item, and the total in labelled parentheses repeating it: the
      // figure read is the item's, printed on its own, and its copy is the
      // aside. A refund slip prints its total that way too.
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
          graded(12.5, 0.8, 'debit', 0),
        );
        expect(parseReceiptOcrText('Shop\nJacket $5.00\nTotal (US$12.50)')).toEqual(
          graded(12.5, 0.8, 'credit', 0.5),
        );
        expect(
          parseReceiptOcrText('Shop\nJacket 59.99 USD\nTax 4.80 USD\nTotal (USD 64.79)'),
        ).toEqual(graded(64.79, 0.8, 'debit', 0));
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
        // OCR lost the closing parenthesis, joined and where Vision hands the
        // figure back on a line of its own.
        for (const text of ['Shop\nTotal $12.50\n(Reg $15.00', 'Shop\nTotal\n$12.50\n(Reg\n$15.00']) {
          const result = parseReceiptOcrText(text);
          expect(result).withContext(text).toEqual(graded(12.5, 0.6, 'debit', 0.3));
          expect(result.amountDemotion).withContext(text).toBe('aside');
        }
      });

      it('reads no aside into the line after an unclosed parenthesis where that line has a word of its own', () => {
        // (Open 9-5 never closes; Total $12.50 is a new line of the receipt.
        // Nor are parentheses that hold a figure and its sign alone an aside.
        for (const text of ['Shop\n(Open 9-5\nTotal $12.50', 'Shop\nItem $3.00\nTotal ($12.50']) {
          const result = parseReceiptOcrText(text);
          expect(result).withContext(text).toEqual(jasmine.objectContaining({ amount: 12.5, amountConfidence: 0.8 }));
          expect(result.amountDemotion).withContext(text).toBeUndefined();
        }
      });

      it('reads past a total printed after a parenthesis that never closes, flagged, the cost of the rule', () => {
        // As its closed form, Total (incl. tax $12.50), already reads.
        const result = parseReceiptOcrText('Shop\nItem $3.00\nTotal (incl. tax $12.50');
        expect(result).toEqual(graded(3, 0.6, 'debit', 0.3));
        expect(result.amountDemotion).toBe('aside');
      });

      it('reads a regular price printed with no parenthesis as the total, the known gap', () => {
        expect(parseReceiptOcrText('Shop\nTotal $12.50\nReg. Price $15.00')).toEqual(graded(15, 0.8, 'debit', 0));
      });

      it('reads a label glued to its sign as a label, and the figure as an aside', () => {
        // Any three capitals before a sign used to be the sign's own, so
        // (REG$ read as accounting parentheses and the regular price as a
        // refund's total. REG is no currency's letters.
        const result = parseReceiptOcrText('Shop\nTotal $12.50\n(REG$15.00)');
        expect(result).toEqual(graded(12.5, 0.6, 'debit', 0.3));
        expect(result.amountDemotion).toBe('aside');
      });

      it("keeps the capitals a currency is written with as the sign's own", () => {
        // The platform's own sign (NT$, HK$), the letters a code begins with
        // (US$, S$), a whole code before its sign (USD$).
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
        // ALL is the Albanian lek's code, and nothing but its meaning tells
        // it from a label.
        expect(parseReceiptOcrText('Shop\nTotal $12.50\n(ALL$15.00)')).toEqual(graded(15, 0.8, 'credit', 0.5));
      });
    });
  });

  describe('which way the money moved', () => {
    // A refund slip prints its total as a negative, and only the typography
    // says so: a minus, an accounting triangle or accounting parentheses on the
    // winning figure itself. No word is read, in any language (ADR 0008), and
    // the amount stays a positive magnitude whichever way the money moved.
    const reading = (amount: number, direction: 'credit' | 'debit', directionConfidence: number) =>
      jasmine.objectContaining({ amount, direction, directionConfidence });

    it('reads a negative mark on the total as a credit and keeps the amount positive', () => {
      // A minus counts after the line start, a space, a colon, an equals sign,
      // a Han or Hangul label or an opening parenthesis, or right after the
      // currency sign, and OCR hands a printed minus back as any of five
      // dashes. A minus glued to a reference (SKU-1234, 03-3461-8901) or to
      // kana still does not count. The first row's tier proves the figure was
      // read as money rather than dropped as a negative number.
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
        // Pins for what a sign may carry before it: the capitals of HK$ and
        // US$, both before a minus and inside parentheses.
        'Total -HK$12.50',
        'Total (US$12.50)',
      ]) {
        expect(parseReceiptOcrText(`Shop\n${line}`))
          .withContext(line)
          .toEqual(reading(12.5, 'credit', 0.5));
      }
    });

    it('reads a whole number printed negative beside money as the total, never a count', () => {
      // A pin: a marked figure is no count of what a price buys.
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
      // A pin: the colon was read from the start, and this keeps it read.
      expect(parseReceiptOcrText('店舗\n合計：-¥1,280')).toEqual(reading(1280, 'credit', 0.5));
    });

    it('reads a minus glued to a Han or Hangul label as a credit', () => {
      // The label and the figure print as one run, so there is no space or
      // colon for the minus to follow. Two scripts are named: typography, not
      // a word table (ADR 0008).
      expect(parseReceiptOcrText('Shop\n合計-1,280')).toEqual(reading(1280, 'credit', 0.5));
      expect(parseReceiptOcrText('Shop\n合計-¥1,280')).toEqual(reading(1280, 'credit', 0.5));
      expect(parseReceiptOcrText('Shop\n합계-5,900')).toEqual(reading(5900, 'credit', 0.5));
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

    it('reads no credit from a mark that does not negate the winning figure', () => {
      const cases: [text: string, amount: number][] = [
        // The closing dash a Japanese receipt prints against alteration.
        ['領収書\n金額 ¥10,000-', 10000],
        // The gap between a description and its price.
        ['Cafe\nLatte - $4.50', 4.5],
        // A minus glued to a reference, a phone number or a row of dashes.
        ['Shop\nSKU-1234', 1234],
        ['Shop\nTEL 03-3461-8901', 8901],
        // Pin: a closing parenthesis does not open the gate the way an opening
        // one does, so an area code's minus is not a credit.
        ['Shop\nTEL (03)-3461', 3461],
        ['Shop\nNo.-123', 123],
        // Pin: OCR hands the katakana long-vowel mark back as a hyphen, so kana
        // does not open the gate; the first 480 is no credit, and the total
        // beside it has no twin.
        ['Shop\nアイスコーヒ-480\n合計 480', 480],
        ['Shop\n----$12.50', 12.5],
        // Pins: a triangle between two runs of digits joins them, as a dash
        // does.
        ['Shop\nRef 12▲1,280', 1280],
        ['Shop\nTEL 03▲3461▲8901', 8901],
        // Parentheses around a count.
        ['Shop\nPoints (100)', 100],
      ];
      for (const [text, amount] of cases) {
        expect(parseReceiptOcrText(text))
          .withContext(text)
          .toEqual(reading(amount, 'debit', 0));
      }
      // Parentheses around words and a figure are no credit either, but the
      // figure is an aside, and its type is asked about.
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
      // The same figure twice — a card line repeating the total, a refund
      // quoting the sale it reverses — is read whichever order it prints in.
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
      // The slip's 14:32 holds a plain 14, the same value as its whole-dollar
      // total, and is no copy of it.
      expect(
        parseReceiptOcrText(
          'HARBOUR SUPPLIES\n2026-09-28 14:32\nREFUND\nItem -$14.00\nTOTAL -$14.00',
        ),
      ).toEqual(reading(14, 'credit', 0.5));
      // A pin: a total read from the plain numbers has no money to compare
      // with, so every figure of its value is a copy.
      expect(parseReceiptOcrText('Shop\n-480\n480')).toEqual(reading(480, 'debit', 0.3));
    });

    it('reads the direction from the total that survives the cash-tendered demotion', () => {
      // The largest figure, the 50 handed over, is unmarked; the total it was
      // change for is the one that carries the minus.
      expect(parseReceiptOcrText('Shop\nTotal -$43.10\nCash $50.00\nChange $6.90')).toEqual(
        jasmine.objectContaining({
          amount: 43.1,
          amountConfidence: 0.6,
          direction: 'credit',
          directionConfidence: 0.5,
        }),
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

    it('reads no credit when no amount was found', () => {
      expect(parseReceiptOcrText('Shop\nThanks for visiting')).toEqual(reading(0, 'debit', 0));
    });

    describe('what it leaves alone', () => {
      // Documentation of where the reading stops. Most of these hold however
      // the marks are read. The pins: the lone zero holds the zero skip in
      // place, and the cases after the Japanese and Korean receipts hold
      // today's readings against three rules that were weighed and turned
      // down (ADR 0185, What was rejected). Each is a net gain in corrections
      // on the battery; each was turned down for where its errors land.
      // Counting only the copies that carry their own sign or are written
      // like money flips the size on a priced line and the tender-line twins,
      // and files purchases as refunds. Reading a figure marked by
      // parentheses alone, beside an unmarked one at least half its size, as
      // a restatement flips the lone parenthesised figures and leaves refund
      // slips doubted. Asking unsigned parentheses for a decimal fraction
      // flips the points line, and loses the sign-less credits with it.

      it('never reads a credit from a zero, so a "-0.00" change line stays a purchase', () => {
        expect(parseReceiptOcrText('Shop\nTotal $12.50\nChange -$0.00')).toEqual(
          reading(12.5, 'debit', 0),
        );
        // The pin: with nothing else to win, a zero that were a candidate
        // would win, and its minus would read as a credit.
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
        // The probe's セブン-イレブン and 스타벅스 receipts, line by line, with their
        // hyphenated phone, address and registration numbers, plus the short
        // receipts the cases above already read.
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

      it("reads a size on a priced line as a copy of a refund's total, the known gap", () => {
        // The bare 10 of 10m is a count beside the price on its line (ADR
        // 0186), and a figure on a line that prints money is a copy of a total
        // of its value, so it twins the total unmarked. A pin: counting only
        // the copies that carry their own sign or are written like money reads
        // this refund as a credit, and costs the purchases of the next case
        // their twin.
        expect(parseReceiptOcrText('Shop\nMooring rope 10m -$10.00\nTOTAL -$10.00')).toEqual(
          reading(10, 'debit', 0.3),
        );
      });

      it('keeps a purchase twinned when its tender line prints the total negative', () => {
        // A pin: neither bare total carries a sign of its own (two spaces from
        // the yen, or none in its run), so that copy rule would keep only the
        // negative tender line and file the sale as a refund. The second is one
        // line, as Vision joins it; split as TOTAL 14 and Card -$14, the bare
        // 14 is not printed as money, and the receipt reads 14 credit 0.5.
        expect(parseReceiptOcrText('Shop\nTotal ¥  480\nVISA -¥480')).toEqual(
          reading(480, 'debit', 0.3),
        );
        expect(parseReceiptOcrText('Shop\nTOTAL 14 Card -$14')).toEqual(reading(14, 'debit', 0.3));
      });

      it("keeps a purchase twinned when a count of its total's value shares a line with money", () => {
        // A pin: the bare 14 is a count on its line, but a copy is read off the
        // line, not the tier. Reading the copies off the tier files this sale
        // as a refund.
        expect(parseReceiptOcrText('Shop\nCard -$14\nTOTAL 14 Tax $1.04')).toEqual(
          reading(14, 'debit', 0.3),
        );
      });

      it('reads no credit off a figure a larger count might have been the total in place of, the known gap', () => {
        // The larger bare figure might be the total, and it carries no mark,
        // whether it shares the marked figure's line or stands where a total
        // does on another. The amount read is a smaller figure, graded under
        // the bar, the known gap.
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
        // A pin: a count of what a price buys argues with the item, not the
        // total, and a count before a price printed again argues with neither.
        expect(parseReceiptOcrText('REFUND\nItem 12 -$5.00\nTax -$0.40\nTotal -$5.40')).toEqual(
          reading(5.4, 'credit', 0.5),
        );
        expect(parseReceiptOcrText('REFUND\nPack of 12 -$10.00\nTotal -$10.00')).toEqual(
          reading(10, 'credit', 0.5),
        );
      });

      it("reads half of a time of the total's value as an unmarked copy of it", () => {
        // A pin: a time is never the total, but where it repeats the total's
        // value it twins the mark, so a sale whose bare total line prints no
        // currency mark is not filed as a refund off its card line alone.
        expect(parseReceiptOcrText('Shop\nTotal 32\n14:32 Card -$32.00')).toEqual(
          reading(32, 'debit', 0.3),
        );
        expect(parseReceiptOcrText('REFUND\n2026-09-28 14:14 TOTAL -$14.00')).toEqual(
          reading(14, 'debit', 0.3),
        );
      });

      it("reads a count of a refund's own value on a priced line as a copy of its total, the known gap", () => {
        // The 12 is a count on a line that prints money, which makes it a copy
        // of the total, unmarked, as the size above is (ADR 0186).
        expect(parseReceiptOcrText('Shop\nPack of 12 -$12.00\nTotal -$12.00')).toEqual(
          reading(12, 'debit', 0.3),
        );
      });

      it('reads a lone parenthesised figure as a credit, the known gap', () => {
        // The price with tax, printed in parentheses under the total, outranks
        // it, and parentheses around money are a credit mark. A pin: reading a
        // figure marked by parentheses alone, beside an unmarked one at least
        // half its size, as a restatement turns it into a purchase graded 0.3,
        // and loses the refund slips of the next case.
        expect(parseReceiptOcrText('店\n合計 ¥1,180\n(¥1,280)')).toEqual(
          reading(1280, 'credit', 0.5),
        );
      });

      it("reads a refund slip's lone parenthesised total as a credit", () => {
        // A pin, and the refunds that restatement rule would lose: the slips
        // print their total exactly as the case above prints its restatement.
        expect(parseReceiptOcrText('REFUND\nJacket $59.99\nTax $4.80\n($64.79)')).toEqual(
          reading(64.79, 'credit', 0.5),
        );
        expect(parseReceiptOcrText('返品\nジャケット ¥5,980\n消費税 ¥598\n(¥6,578)')).toEqual(
          reading(6578, 'credit', 0.5),
        );
      });

      it('reads a labelled figure in parentheses that outranks the total as a credit, the known gap', () => {
        // A pin: the same restatement rule reads it as a purchase graded 0.3.
        // The amount is wrong either way.
        expect(parseReceiptOcrText('Shop\nTotal $59.99\nWas ($79.99)')).toEqual(
          reading(79.99, 'credit', 0.5),
        );
      });

      it('reads a points line in parentheses as a credit on a receipt that prints no currency sign, the known gap', () => {
        // With no sign, the grouped 1,250 is the only figure written like
        // money, so it outranks the plain total, and parentheses around money
        // are a credit mark. A pin: asking unsigned parentheses for a decimal
        // fraction reads it as a plain purchase, and the sign-less refund
        // slips (合計 (1,280)) as purchases with it. Where the total carries
        // a sign, the points line loses to it.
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
