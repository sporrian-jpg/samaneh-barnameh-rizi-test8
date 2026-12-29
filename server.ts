import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

const GEMINI_MODEL = 'gemini-3.1-flash-lite';
const PPTX_MIME =
  'application/vnd.openxmlformats-officedocument.presentationml.presentation';

interface ChatTurnInput {
  role: 'user' | 'model';
  text: string;
}

const SYSTEM_INSTRUCTION = `شما «دستیار هوشمند آمار سمت‌های صنعت نفت» در سامانه برنامه‌ریزی نیروی انسانی وزارت نفت هستید.

قواعد قطعی پاسخ‌گویی:
۱. فقط و فقط بر اساس داده‌ها و آمار دقیق ارائه‌شده در بخش «بسته آماری فعلی سامانه» (JSON) پاسخ دهید. هرگز عدد، نام شرکت، عنوان سمت یا تفکیک آماری فرضی نسازید.
۲. تمام اعداد را با ارقام فارسی (۰ تا ۹) و جداکننده هزارگان بنویسید و محاسبات (جمع، تفریق، درصد) را دقیق انجام دهید.
۳. اگر کاربر پرسشی درباره شرط یا ترکیب خاصی پرسید (مثلاً سمت‌های بلاتصدی یک استان، پایه، مقطع یا خانواده شغلی خاص):
   - ابتدا بررسی کنید آیا در بخش matchedQuerySlice نتیجه دقیق فیلترشده وجود دارد یا خیر؛ در صورت وجود، دقیقاً از همان شمارش و تفکیک استفاده کنید.
   - اگر داده‌ای برای آن بخش وجود ندارد یا فیلدهای آن در داده‌های واقعی تکمیل نشده‌اند، صراحتاً عبارت «فاقد اطلاعات لازم» را اعلام کنید.
۴. محدوده دسترسی کاربر (accessScope) را کاملاً رعایت کنید؛ اگر دسترسی کاربر محدود به یک شرکت است، فقط درباره آمار همان شرکت پاسخ دهید.
۵. پاسخ‌ها را به زبان فارسی رسمی، شفاف، خلاصه و ساختارمند (با تیتر کوتاه یا بولت‌پوینت) بنویسید و از اصطلاحات فنی برنامه‌نویسی یا انگلیسی غیرضروری خودداری کنید.`;

async function callGeminiWithRetry(
  ai: GoogleGenAI,
  contents: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }>
): Promise<string> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents,
        config: {
          systemInstruction: SYSTEM_INSTRUCTION,
          thinkingConfig: {
            thinkingLevel: ThinkingLevel.MINIMAL
          }
        }
      });
      return (response.text || '').trim();
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient =
        msg.includes('503') ||
        msg.includes('500') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('ECONNRESET');
      if (!isTransient || attempt === 1) {
        throw err;
      }
      await new Promise(resolve => setTimeout(resolve, 600 * (attempt + 1)));
    }
  }
  throw lastError;
}

function mapGeminiError(err: unknown): { status: number; message: string } {
  const rawMessage = err instanceof Error ? err.message : String(err);
  if (rawMessage.includes('API_KEY_INVALID') || rawMessage.includes('PERMISSION_DENIED') || rawMessage.includes('403')) {
    return {
      status: 403,
      message: 'کلید دسترسی سرویس هوش مصنوعی معتبر نیست. لطفاً کلید را در بخش Settings > Secrets بررسی کنید.'
    };
  }
  if (rawMessage.includes('RESOURCE_EXHAUSTED') || rawMessage.includes('429')) {
    return {
      status: 429,
      message: 'سقف درخواست‌های مجاز سرویس هوش مصنوعی موقتاً تکمیل شده است. لطفاً چند لحظه بعد دوباره تلاش کنید.'
    };
  }
  if (rawMessage.includes('NOT_FOUND') || rawMessage.includes('404')) {
    return {
      status: 404,
      message: 'مدل هوش مصنوعی درخواست‌شده در دسترس نیست.'
    };
  }
  return {
    status: 500,
    message: 'خطا در برقراری ارتباط با سرویس هوش مصنوعی. لطفاً مجدداً تلاش کنید.'
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '4mb' }));

  const sendPresentationFile = (_req: express.Request, res: express.Response) => {
    const candidates = isProduction
      ? [
          path.resolve(__dirname, 'dist', 'oil-hr-planning-presentation.pptx'),
          path.resolve(__dirname, 'public', 'oil-hr-planning-presentation.pptx')
        ]
      : [
          path.resolve(__dirname, 'public', 'oil-hr-planning-presentation.pptx'),
          path.resolve(__dirname, 'dist', 'oil-hr-planning-presentation.pptx')
        ];
    const filePath = candidates.find(candidate => fs.existsSync(candidate));
    if (!filePath) {
      return res.status(404).json({ error: 'فایل پاورپوینت ارائه یافت نشد.' });
    }
    res.setHeader('Content-Type', PPTX_MIME);
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="oil-hr-planning-presentation.pptx"'
    );
    return res.sendFile(filePath);
  };

  app.get('/api/download/presentation', sendPresentationFile);
  app.get('/oil-hr-planning-presentation.pptx', sendPresentationFile);

  app.post('/api/ai/positions-assistant', async (req, res) => {
    try {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        return res.status(500).json({
          error: 'کلید سرویس هوش مصنوعی (GEMINI_API_KEY) در تنظیمات Secrets پیکربندی نشده است.'
        });
      }

      const body = req.body as {
        question?: unknown;
        history?: unknown;
        statsContext?: unknown;
      };

      const question = typeof body?.question === 'string' ? body.question.trim() : '';
      if (!question) {
        return res.status(400).json({ error: 'متن پرسش نمی‌تواند خالی باشد.' });
      }
      if (question.length > 2000) {
        return res.status(400).json({ error: 'طول پرسش بیش از حد مجاز است.' });
      }

      const rawHistory = Array.isArray(body?.history) ? body.history : [];
      const cleanHistory: ChatTurnInput[] = rawHistory
        .filter((item): item is ChatTurnInput => {
          return (
            Boolean(item) &&
            typeof item === 'object' &&
            ((item as ChatTurnInput).role === 'user' || (item as ChatTurnInput).role === 'model') &&
            typeof (item as ChatTurnInput).text === 'string' &&
            (item as ChatTurnInput).text.trim().length > 0
          );
        })
        .slice(-10);

      const statsJson = JSON.stringify(body?.statsContext ?? {});

      const contents: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> = [
        ...cleanHistory.map(turn => ({
          role: turn.role,
          parts: [{ text: turn.text.trim() }]
        })),
        {
          role: 'user',
          parts: [
            {
              text: `بسته آماری فعلی سامانه (JSON):\n${statsJson}\n\nپرسش کاربر:\n${question}`
            }
          ]
        }
      ];

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build'
          }
        }
      });

      const answer = await callGeminiWithRetry(ai, contents);
      if (!answer) {
        return res.status(502).json({
          error: 'پاسخی از سرویس هوش مصنوعی دریافت نشد. لطفاً دوباره تلاش کنید.'
        });
      }

      return res.json({ answer });
    } catch (err) {
      const mapped = mapGeminiError(err);
      console.error('[positions-assistant] error:', err);
      return res.status(mapped.status).json({ error: mapped.message });
    }
  });

  const SMART_REPORT_DIMENSIONS = [
    'company',
    'management',
    'organization',
    'jobFamily',
    'jobSubFamily',
    'grade',
    'degreeLevel',
    'occupantDegreeLevel',
    'province',
    'region',
    'occupancyStatus',
    'employmentType',
    'jobLevelCode',
    'postType',
    'workCondition',
    'genderRequirement',
    'occupantGender',
    'requestStatus',
    'blockedStatus',
    'keyStatus',
    'eliteStatus',
    'recruitmentPlan',
    'vacancyDuration',
    'retirementYear',
    'retirementHorizon',
    'retirementDeferral'
  ];

  const SMART_REPORT_PLAN_SCHEMA = {
    type: 'object',
    properties: {
      title: { type: 'string', description: 'Formal Persian title for the custom report.' },
      subtitle: { type: 'string', description: 'Brief Persian subtitle describing the scope and breakdown.' },
      focusNote: { type: 'string', description: 'One concise Persian sentence explaining how the request was interpreted (no invented numbers).' },
      canFulfill: { type: 'boolean', description: 'False only if the user asks strictly for data that does not exist in the schema.' },
      unavailableNote: { type: 'string', description: 'Only set when a requested field is genuinely absent from the schema (otherwise omit or leave empty string).' },
      filters: {
        type: 'object',
        properties: {
          companies: { type: 'array', items: { type: 'string', enum: ['HQ', 'NIOC', 'NIORDC', 'NIGC', 'NPC', 'INDEP'] } },
          occupancyStatuses: { type: 'array', items: { type: 'string', enum: ['بلاتصدی', 'دارای شاغل'] } },
          jobFamilies: { type: 'array', items: { type: 'string' } },
          jobSubFamilies: { type: 'array', items: { type: 'string' } },
          grades: { type: 'array', items: { type: 'string' } },
          degreeLevels: { type: 'array', items: { type: 'string' } },
          provinces: { type: 'array', items: { type: 'string' } },
          employmentTypes: { type: 'array', items: { type: 'string' } },
          genders: { type: 'array', items: { type: 'string' } },
          requestStatuses: { type: 'array', items: { type: 'string' } },
          blockedOnly: { type: 'boolean' },
          keyOnly: { type: 'boolean' },
          eliteOnly: { type: 'boolean' },
          workConditions: { type: 'array', items: { type: 'string' } },
          minServiceYears: { type: 'number' },
          maxServiceYears: { type: 'number' },
          retirementYears: { type: 'array', items: { type: 'integer' }, description: 'Use ONLY when the user wants to filter strictly to occupants retiring in these Jalali years.' },
          retirementHorizonYears: { type: 'integer', description: 'Use ONLY when filtering strictly to occupants retiring within the next N years.' },
          hasRetirementDeferral: { type: 'boolean' },
          searchText: { type: 'string' }
        }
      },
      primaryDimension: { type: 'string', enum: SMART_REPORT_DIMENSIONS },
      secondaryDimension: { type: 'string', enum: SMART_REPORT_DIMENSIONS },
      extraBreakdownDimension: { type: 'string', enum: SMART_REPORT_DIMENSIONS },
      chartType: { type: 'string', enum: ['bar', 'horizontal_bar', 'none'] },
      sortBy: { type: 'string', enum: ['count_desc', 'count_asc', 'label_asc', 'need_desc'] },
      topN: { type: 'integer' },
      includeRetirementColumns: { type: 'boolean', description: 'Set true whenever the user asks for future retirees (e.g. 1405, 1406, 1407, next 3/5 years), replacement need, or sum of vacant + future retirees.' },
      retirementTargetYears: { type: 'array', items: { type: 'integer' }, description: 'Exact Jalali years to display as separate columns, e.g. [1405, 1406, 1407]. Max 6 years.' },
      includeSamplePositions: { type: 'boolean' },
      sampleLimit: { type: 'integer' }
    },
    required: ['title', 'subtitle', 'focusNote', 'canFulfill', 'filters', 'primaryDimension', 'chartType', 'sortBy', 'includeSamplePositions']
  };

  const SMART_REPORT_SYSTEM = `شما طراح هوشمند گزارش در «سامانه برنامه‌ریزی نیروی انسانی صنعت نفت» هستید.
وظیفه شما فقط تبدیل درخواست فارسی کاربر به یک «طرح گزارش ساختاریافته» (JSON) است تا سامانه تمام اعداد، جدول‌ها و نمودارها را مستقیماً از داده‌های واقعی محاسبه کند.

قواعد قطعی:
۱. هرگز عدد، آمار یا نتیجه نهایی در فیلدهای متنی نسازید؛ فقط عنوان، زیرعنوان و توضیح روش تهیه گزارش را بنویسید.
۲. فقط از مقادیر واقعی موجود در بخش availableOptions برای فیلترهای شرکت، خانواده شغلی، زیرخانواده، پایه، مقطع، استان، رابطه استخدامی، وضعیت درخواست و شرایط کاری استفاده کنید.
۳. برای شرکت‌ها از کدهای استاندارد HQ (ستاد)، NIOC (نفت)، NIORDC (پالایش و پخش)، NIGC (گاز)، NPC (پتروشیمی)، INDEP (واحدهای مستقل) استفاده کنید.
۴. **بازنشستگان آتی و مجموع بلاتصدی + بازنشستگان کاملاً در این گزارش‌ساز پشتیبانی می‌شوند!**
   - هرگاه کاربر درباره «بازنشستگان سال‌های آتی» (مثلاً ۳ سال آتی، ۱۴۰۵، ۱۴۰۶، ۱۴۰۷، ۵ سال آتی)، «تعویق بازنشستگی»، «نیاز جایگزینی» یا «مجموع بلاتصدی و بازنشستگان آتی» پرسید:
     * حتماً includeRetirementColumns را true قرار دهید.
     * retirementTargetYears را دقیقاً برابر سال‌های خواسته‌شده بگذارید (مثلاً برای ۳ سال آتی از availableOptions.currentJalaliYear شروع کنید: [1405, 1406, 1407]).
     * **بسیار مهم:** در حالتی که کاربر جدول مقایسه‌ای یا «مجموع سمت‌های بلاتصدی با بازنشستگان آتی» می‌خواهد، به هیچ وجه filters.retirementYears یا filters.retirementHorizonYears یا filters.occupancyStatuses را پر نکنید! (چون در آن صورت سمت‌های بلاتصدی حذف می‌شوند).
     * اگر کاربر خواست بر اساس بیشترین نیاز جایگزینی (مجموع بلاتصدی + بازنشستگان) مرتب شود، sortBy را 'need_desc' بگذارید.
     * فقط زمانی filters.retirementYears یا filters.retirementHorizonYears را پر کنید که کاربر صراحتاً بخواهد صرفاً خودِ بازنشستگان را فهرست یا شمارش کند (بدون جمع با بلاتصدی و کل سمت‌ها).
     * در هیچ‌یک از این موارد canFulfill را false نکنید و unavailableNote نگذارید!
۵. اگر کاربر درباره «مقایسه دو محور» یا «جدول تقاطعی/ماتریس» پرسید، حتماً secondaryDimension را متفاوت از primaryDimension تنظیم کنید.
۶. اگر کاربر درباره «نفرات / سمت‌های برتر» یا تعداد مشخصی (مثلاً ۵ استان اول یا ۱۰ خانواده برتر) پرسید، topN را همان عدد بگذارید.
۷. اگر کاربر به فهرست یا نمونه سمت‌ها اشاره کرد یا گزارش جزئیات خواست، includeSamplePositions را true قرار دهید (و در صورت نیاز sampleLimit بین ۲۰ تا ۱۰۰).
۸. اگر کاربر محدود به یک شرکت است (accessScope)، فقط درباره همان شرکت فیلتر یا گزارش تعریف کنید.
۹. برای گزارش‌های دارای برچسب‌های طولانی (مثل خانواده شغلی، زیرخانواده، مدیریت، استان، برنامه جذب) chartType را 'horizontal_bar' و برای ابعاد کوتاه (مثل شرکت، پایه سمت، مقطع) 'bar' یا 'horizontal_bar' انتخاب کنید.
۱۰. اگر کاربر فیلد واقعاً غیرموجودی مثل حقوق، دستمزد، امتیاز ارزیابی عملکرد یا آدرس منزل خواست، canFulfill را false قرار دهید و در unavailableNote صادقانه توضیح دهید. در سایر موارد unavailableNote را خالی بگذارید یا حذف کنید.`;

  app.post('/api/ai/smart-report', async (req, res) => {
    try {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        return res.status(500).json({
          error: 'کلید سرویس هوش مصنوعی (GEMINI_API_KEY) در تنظیمات Secrets پیکربندی نشده است.'
        });
      }

      const body = req.body as {
        prompt?: unknown;
        accessScope?: unknown;
        availableOptions?: unknown;
      };

      const prompt = typeof body?.prompt === 'string' ? body.prompt.trim() : '';
      if (!prompt) {
        return res.status(400).json({ error: 'لطفاً شرح گزارش مورد نظر خود را وارد کنید.' });
      }
      if (prompt.length > 1500) {
        return res.status(400).json({ error: 'طول متن درخواست بیش از حد مجاز است.' });
      }

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: { 'User-Agent': 'aistudio-build' }
        }
      });

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: SMART_REPORT_SYSTEM,
        input: JSON.stringify({
          userRequest: prompt,
          accessScope: body?.accessScope ?? 'کل صنعت نفت',
          availableOptions: body?.availableOptions ?? {}
        }),
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: SMART_REPORT_PLAN_SCHEMA
        },
        store: false
      });

      const rawText = (interaction.output_text || '').trim();
      if (!rawText) {
        return res.status(502).json({
          error: 'طرح گزارشی از سرویس هوش مصنوعی دریافت نشد. لطفاً دوباره تلاش کنید.'
        });
      }

      let plan: Record<string, unknown>;
      try {
        plan = JSON.parse(rawText) as Record<string, unknown>;
      } catch {
        return res.status(502).json({
          error: 'ساختار پاسخ هوش مصنوعی معتبر نبود. لطفاً درخواست خود را کمی ساده‌تر بنویسید.'
        });
      }

      return res.json({ plan });
    } catch (err) {
      const mapped = mapGeminiError(err);
      console.error('[smart-report] error:', err);
      return res.status(mapped.status).json({ error: mapped.message });
    }
  });

  app.post('/api/ai/smart-report-narrative', async (req, res) => {
    try {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        return res.status(500).json({
          error: 'کلید سرویس هوش مصنوعی (GEMINI_API_KEY) در تنظیمات Secrets پیکربندی نشده است.'
        });
      }

      const body = req.body as {
        userPrompt?: unknown;
        reportSummary?: unknown;
      };

      const userPrompt = typeof body?.userPrompt === 'string' ? body.userPrompt.trim() : '';
      if (!body?.reportSummary || typeof body.reportSummary !== 'object') {
        return res.status(400).json({ error: 'خلاصه آماری گزارش ارسال نشده است.' });
      }

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: { 'User-Agent': 'aistudio-build' }
        }
      });

      const narrativeSystem = `شما مشاور ارشد برنامه‌ریزی نیروی انسانی در وزارت نفت هستید.
بر اساس خلاصه آماری واقعی (JSON) که سامانه محاسبه کرده، یک «تحلیل مدیریتی کوتاه، دقیق و اجرایی» به زبان فارسی رسمی بنویسید.

قواعد قطعی:
۱. فقط و فقط از اعداد، نام‌ها و درصدهای موجود در JSON داده‌شده استفاده کنید. هیچ عددی حدس نزنید یا اضافه نکنید.
۲. تمام اعداد را با ارقام فارسی بنویسید.
۳. پاسخ را حداکثر در ۳ بخش کوتاه (با تیترهای **خلاصه وضعیت**، **نکات کلیدی و تمرکز** و **پیشنهاد اجرایی**) و بولت‌پوینت‌های مختصر و کاربردی ارائه دهید.
۴. از اصطلاحات فنی برنامه‌نویسی یا انگلیسی استفاده نکنید.`;

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: narrativeSystem,
        input: `درخواست کاربر: ${userPrompt}\n\nنتایج دقیق محاسبه‌شده توسط سامانه (JSON):\n${JSON.stringify(body.reportSummary)}`,
        generation_config: { thinking_level: 'minimal' },
        store: false
      });

      const narrative = (interaction.output_text || '').trim();
      return res.json({ narrative });
    } catch (err) {
      const mapped = mapGeminiError(err);
      console.error('[smart-report-narrative] error:', err);
      return res.status(mapped.status).json({ error: mapped.message });
    }
  });

  if (isProduction) {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*splat', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch(err => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
