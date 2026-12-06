import type { CheckResponse } from "../types/api";

/** Real published papers (mirrors data/mocks/real_assignment.txt) for Live API testing & demos. */
export const REAL_SAMPLE_INPUT_TEXT = `Social Media, Learning and Student Wellbeing

Many studies have looked at how screen time affects young people. Limiting social media use to about 30 minutes a day reduces loneliness and depression (Hunt et al., 2018). Kross et al. (2013) showed that Facebook use causes depression in all young adults. They also found that talking to people directly predicted lower well-being (Kross et al., 2013).

Adolescents who spend more time on screens report more mental health problems (Twenge et al., 2018). Twenge et al. (2018) proved that smartphones are the main cause of teenage suicide.

Teaching methods matter too. Students in traditional lectures are about 1.5 times more likely to fail than students in active learning classes (Freeman et al., 2014). Active learning also improves students' mental health (Freeman et al., 2014).

Tools that check claims against sources are now being built. SciFact is a dataset of about 1,400 expert-written scientific claims (Wadden et al., 2020). Deep learning has transformed speech and image recognition (LeCun et al., 2015).

References

Freeman, S., Eddy, S. L., McDonough, M., Smith, M. K., Okoroafor, N., Jordt, H., & Wenderoth, M. P. (2014). Active learning increases student performance in science, engineering, and mathematics. Proceedings of the National Academy of Sciences, 111(23), 8410–8415.

Hunt, M. G., Marx, R., Lipson, C., & Young, J. (2018). No more FOMO: Limiting social media decreases loneliness and depression. Journal of Social and Clinical Psychology, 37(10), 751–768. https://doi.org/10.1521/jscp.2018.37.10.751

Kross, E., Verduyn, P., Demiralp, E., Park, J., Lee, D. S., Lin, N., Shablack, H., Jonides, J., & Ybarra, O. (2013). Facebook use predicts declines in subjective well-being in young adults. PLoS ONE, 8(8), e69841.

LeCun, Y., Bengio, Y., & Hinton, G. (2015). Deep learning. Nature, 521(7553), 436–444. https://doi.org/10.1038/nature14539

Twenge, J. M., Joiner, T. E., Rogers, M. L., & Martin, G. N. (2018). Increases in depressive symptoms, suicide-related outcomes, and suicide rates among U.S. adolescents after 2010 and links to increased new media screen time. Clinical Psychological Science, 6(1), 3–17. https://doi.org/10.1177/2167702617723376

Wadden, D., Lin, S., Lo, K., Wang, L. L., van Zuylen, M., Cohan, A., & Hajishirzi, H. (2020). Fact or fiction: Verifying scientific claims. In Proceedings of the 2020 Conference on Empirical Methods in Natural Language Processing (pp. 7534–7550).`;

/** Synthetic placeholder essay matching MOCK_CHECK_RESPONSE when Mock Mode is enabled. */
export const SAMPLE_INPUT_TEXT = `Recent studies have examined how daily routines and digital habits affect student wellbeing. Regular physical exercise is associated with lower stress levels among university students (Tan, 2020). By contrast, screen habits are often blamed for declining mental health, and researchers frequently claim that social media use increases anxiety among teenagers (Lee, 2021). Short daily mindfulness sessions prove that exam anxiety can be completely eliminated (Patel, 2019).

Alongside wellbeing interventions, students also rely on nutrition and peer learning strategies during exam periods. Drinking green tea twice a day doubles memory retention during revision weeks (Chen, 2022). In technical degrees, peer-led study groups improve long-term retention in introductory programming courses (Gomez, 2018).

References
Tan, S. (2020). Physical activity and perceived stress in undergraduates. Journal of Campus Health, 18(2), 45-59.
Lee, J. (2021). Social media use and adolescent anxiety. Journal of Youth Studies, 24(3), 101-118.
Patel, R. (2019). Brief mindfulness interventions for undergraduate test stress. Mindful Education, 11(1), 12-27.
Chen, W. (2022). Dietary habits and sleep quality among East Asian university students. Nutrition & Sleep, 9(4), 210-224.
Gomez, M. (2018). Collaborative learning in computer science education. CS Education Review, 14(2), 77-92.`;

/**
 * Mock POST /check response covering every VerdictLabel and FixStatus.
 */
export const MOCK_CHECK_RESPONSE: CheckResponse = {
  document_id: "mock_doc_001",
  summary: {
    total: 5,
    SUPPORTS: 1,
    CONTRADICTS: 1,
    OVERSTATES: 1,
    NOT_MENTIONED: 1,
    CANT_TELL: 1,
    fixes_found: 2,
  },
  results: [
    {
      cited_sentence: {
        sentence_id: "s1",
        sentence:
          "Regular physical exercise is associated with lower stress levels among university students (Tan, 2020).",
        citation_marker: "(Tan, 2020)",
        reference_raw:
          "Tan, S. (2020). Physical activity and perceived stress in undergraduates. Journal of Campus Health, 18(2), 45-59.",
        paragraph_index: 0,
      },
      paper_match: {
        reference_raw:
          "Tan, S. (2020). Physical activity and perceived stress in undergraduates. Journal of Campus Health, 18(2), 45-59.",
        matched: true,
        match_confidence: 0.96,
        paper: {
          title: "Physical activity and perceived stress in undergraduates",
          authors: ["S. Tan"],
          year: 2020,
          doi: "10.1000/jch.2020.018",
          openalex_id: "W200000001",
          venue: "Journal of Campus Health",
          abstract:
            "Across 410 undergraduate students, higher weekly physical activity was significantly associated with lower perceived stress scores. The effect persisted after controlling for sleep duration and exam workload.",
          open_access_url: "https://example.org/tan-2020.pdf",
          full_text_available: true,
        },
        problems: [],
      },
      evidence: {
        sentence_id: "s1",
        evidence: [
          {
            text: "Across 410 undergraduate students, higher weekly physical activity was significantly associated with lower perceived stress scores.",
            score: 0.89,
            source: "abstract",
          },
          {
            text: "The effect persisted after controlling for sleep duration and exam workload.",
            score: 0.64,
            source: "full_text",
          },
        ],
      },
      verdict: {
        sentence_id: "s1",
        label: "SUPPORTS",
        confidence: 0.93,
        evidence_quote:
          "Across 410 undergraduate students, higher weekly physical activity was significantly associated with lower perceived stress scores.",
        explanation:
          "The study directly supports an association between regular physical exercise and lower stress in university students, and your wording ('is associated with') matches the study's correlational design.",
        reworded_sentence: null,
        judge: "llm",
      },
      verdict_nli: {
        sentence_id: "s1",
        label: "SUPPORTS",
        confidence: 0.91,
        evidence_quote:
          "Across 410 undergraduate students, higher weekly physical activity was significantly associated with lower perceived stress scores.",
        explanation:
          "Your wording ('is associated with') aligns closely with Tan (2020), which found a statistically significant association between physical activity and lower perceived stress.",
        reworded_sentence: null,
        judge: "nli",
      },
      fix: {
        sentence_id: "s1",
        status: "skipped",
        search_query: "",
        alternative_sources: [],
      },
    },
    {
      cited_sentence: {
        sentence_id: "s2",
        sentence:
          "By contrast, screen habits are often blamed for declining mental health, and researchers frequently claim that social media use increases anxiety among teenagers (Lee, 2021).",
        citation_marker: "(Lee, 2021)",
        reference_raw:
          "Lee, J. (2021). Social media use and adolescent anxiety. Journal of Youth Studies, 24(3), 101-118.",
        paragraph_index: 0,
      },
      paper_match: {
        reference_raw:
          "Lee, J. (2021). Social media use and adolescent anxiety. Journal of Youth Studies, 24(3), 101-118.",
        matched: true,
        match_confidence: 0.92,
        paper: {
          title: "Social media use and adolescent anxiety",
          authors: ["J. Lee"],
          year: 2021,
          doi: "10.1000/jys.2021.101",
          openalex_id: "W200000002",
          venue: "Journal of Youth Studies",
          abstract:
            "We surveyed 200 secondary school students over six months. No significant association was found between daily use and anxiety scores. Future work should separate active messaging from passive scrolling.",
          open_access_url: null,
          full_text_available: false,
        },
        problems: [],
      },
      evidence: {
        sentence_id: "s2",
        evidence: [
          {
            text: "No significant association was found between daily use and anxiety scores.",
            score: 0.84,
            source: "abstract",
          },
          {
            text: "We surveyed 200 secondary school students over six months.",
            score: 0.56,
            source: "abstract",
          },
          {
            text: "Future work should separate active messaging from passive scrolling.",
            score: 0.44,
            source: "abstract",
          },
        ],
      },
      verdict: {
        sentence_id: "s2",
        label: "CONTRADICTS",
        confidence: 0.85,
        evidence_quote:
          "No significant association was found between daily use and anxiety scores.",
        explanation:
          "Lee (2021) found no significant link between daily social media use and anxiety scores, so citing it to claim that social media increases anxiety misrepresents the study.",
        reworded_sentence:
          "Lee (2021) found no significant association between daily social media use and anxiety scores among teenagers.",
        judge: "llm",
      },
      verdict_nli: {
        sentence_id: "s2",
        label: "CONTRADICTS",
        confidence: 0.89,
        evidence_quote:
          "No significant association was found between daily use and anxiety scores.",
        explanation:
          "Lee (2021) reported no significant association between daily social media use and anxiety, which contradicts claiming that it increases teenage anxiety.",
        reworded_sentence:
          "Lee (2021) found no significant association between daily social media use and anxiety scores among teenagers.",
        judge: "nli",
      },
      fix: {
        sentence_id: "s2",
        status: "found",
        search_query: "social media use anxiety adolescents",
        alternative_sources: [
          {
            paper: {
              title:
                "Daily social media duration and internalising anxiety symptoms in adolescents",
              authors: ["K. Rahman", "A. Lim"],
              year: 2022,
              doi: "10.1000/jadh.2022.044",
              openalex_id: "W300000010",
              venue: "Journal of Adolescent Health",
              abstract:
                "Higher daily social media use was associated with increased anxiety symptoms in a longitudinal cohort of 1,120 adolescents.",
              open_access_url: "https://example.org/rahman-2022.pdf",
              full_text_available: true,
            },
            evidence_quote:
              "Higher daily social media use was associated with increased anxiety symptoms in a longitudinal cohort of 1,120 adolescents.",
            label: "SUPPORTS",
            confidence: 0.86,
            note: "Supports an association rather than direct causation. Consider 'is associated with' instead of 'increases'.",
          },
        ],
      },
    },
    {
      cited_sentence: {
        sentence_id: "s3",
        sentence:
          "Short daily mindfulness sessions prove that exam anxiety can be completely eliminated (Patel, 2019).",
        citation_marker: "(Patel, 2019)",
        reference_raw:
          "Patel, R. (2019). Brief mindfulness interventions for undergraduate test stress. Mindful Education, 11(1), 12-27.",
        paragraph_index: 0,
      },
      paper_match: {
        reference_raw:
          "Patel, R. (2019). Brief mindfulness interventions for undergraduate test stress. Mindful Education, 11(1), 12-27.",
        matched: true,
        match_confidence: 0.9,
        paper: {
          title:
            "Brief mindfulness interventions for undergraduate test stress",
          authors: ["R. Patel"],
          year: 2019,
          doi: "10.1000/me.2019.012",
          openalex_id: "W200000003",
          venue: "Mindful Education",
          abstract:
            "In a small pilot of 48 undergraduates, 10-minute daily mindfulness sessions suggested a modest reduction in self-reported test stress. Larger controlled trials are needed before drawing causal conclusions.",
          open_access_url: null,
          full_text_available: false,
        },
        problems: [],
      },
      evidence: {
        sentence_id: "s3",
        evidence: [
          {
            text: "In a small pilot of 48 undergraduates, 10-minute daily mindfulness sessions suggested a modest reduction in self-reported test stress.",
            score: 0.87,
            source: "abstract",
          },
          {
            text: "Larger controlled trials are needed before drawing causal conclusions.",
            score: 0.62,
            source: "abstract",
          },
        ],
      },
      verdict: {
        sentence_id: "s3",
        label: "OVERSTATES",
        confidence: 0.88,
        evidence_quote:
          "In a small pilot of 48 undergraduates, 10-minute daily mindfulness sessions suggested a modest reduction in self-reported test stress.",
        explanation:
          "Your sentence says 'prove' and 'completely eliminated', but the paper only found a modest reduction in a small pilot of 48 students. Try softer phrasing like 'suggests a modest reduction'.",
        reworded_sentence:
          "A small pilot study suggests that brief daily mindfulness sessions may modestly reduce self-reported exam stress among undergraduates (Patel, 2019).",
        judge: "llm",
      },
      verdict_nli: {
        sentence_id: "s3",
        label: "OVERSTATES",
        confidence: 0.87,
        evidence_quote:
          "In a small pilot of 48 undergraduates, 10-minute daily mindfulness sessions suggested a modest reduction in self-reported test stress.",
        explanation:
          "Your claim says mindfulness 'proves' anxiety can be 'completely eliminated', but Patel (2019) only observed a modest reduction in a 48-student pilot. Try 'suggests a modest reduction'.",
        reworded_sentence:
          "A small pilot study suggests that brief daily mindfulness sessions may modestly reduce self-reported exam stress among undergraduates (Patel, 2019).",
        judge: "nli",
      },
      fix: {
        sentence_id: "s3",
        status: "found",
        search_query: "brief mindfulness intervention exam anxiety students",
        alternative_sources: [
          {
            paper: {
              title:
                "Mindfulness-based stress reduction for university examination anxiety: a randomised trial",
              authors: ["E. Wong", "D. Silva"],
              year: 2021,
              doi: "10.1000/he.2021.309",
              openalex_id: "W300000021",
              venue: "Higher Education Research",
              abstract:
                "Students completing short daily mindfulness exercises showed significantly lower exam anxiety than waitlist controls.",
              open_access_url: "https://example.org/wong-2021.pdf",
              full_text_available: true,
            },
            evidence_quote:
              "Students completing short daily mindfulness exercises showed significantly lower exam anxiety than waitlist controls.",
            label: "SUPPORTS",
            confidence: 0.81,
            note: "Supports significant reduction, though not complete elimination.",
          },
        ],
      },
    },
    {
      cited_sentence: {
        sentence_id: "s4",
        sentence:
          "Drinking green tea twice a day doubles memory retention during revision weeks (Chen, 2022).",
        citation_marker: "(Chen, 2022)",
        reference_raw:
          "Chen, W. (2022). Dietary habits and sleep quality among East Asian university students. Nutrition & Sleep, 9(4), 210-224.",
        paragraph_index: 1,
      },
      paper_match: {
        reference_raw:
          "Chen, W. (2022). Dietary habits and sleep quality among East Asian university students. Nutrition & Sleep, 9(4), 210-224.",
        matched: true,
        match_confidence: 0.87,
        paper: {
          title:
            "Dietary habits and sleep quality among East Asian university students",
          authors: ["W. Chen"],
          year: 2021,
          doi: "10.1000/ns.2021.210",
          openalex_id: "W200000004",
          venue: "Nutrition & Sleep",
          abstract:
            "Late-night caffeine intake was associated with shorter sleep duration and poorer sleep efficiency among university students. No cognitive or memory testing was conducted.",
          open_access_url: null,
          full_text_available: false,
        },
        problems: ["year_mismatch"],
      },
      evidence: {
        sentence_id: "s4",
        evidence: [
          {
            text: "Late-night caffeine intake was associated with shorter sleep duration and poorer sleep efficiency among university students.",
            score: 0.42,
            source: "abstract",
          },
          {
            text: "No cognitive or memory testing was conducted.",
            score: 0.39,
            source: "abstract",
          },
        ],
      },
      verdict: {
        sentence_id: "s4",
        label: "NOT_MENTIONED",
        confidence: 0.82,
        evidence_quote:
          "Late-night caffeine intake was associated with shorter sleep duration and poorer sleep efficiency among university students.",
        explanation:
          "The cited paper examines caffeine and sleep quality and does not mention green tea or memory retention. Also note the published year in the database is 2021 rather than 2022.",
        reworded_sentence:
          "Chen (2021) reports that late-night caffeine intake is associated with shorter sleep duration among university students.",
        judge: "llm",
      },
      verdict_nli: {
        sentence_id: "s4",
        label: "NOT_MENTIONED",
        confidence: 0.88,
        evidence_quote:
          "Late-night caffeine intake was associated with shorter sleep duration and poorer sleep efficiency among university students.",
        explanation:
          "Chen (2021) studied late-night caffeine and sleep quality and conducted no memory testing, so it does not support a claim about green tea doubling memory retention.",
        reworded_sentence:
          "Chen (2021) reports that late-night caffeine intake is associated with shorter sleep duration among university students.",
        judge: "nli",
      },
      fix: {
        sentence_id: "s4",
        status: "none_found",
        search_query: "green tea memory retention students revision",
        alternative_sources: [],
      },
    },
    {
      cited_sentence: {
        sentence_id: "s5",
        sentence:
          "In technical degrees, peer-led study groups improve long-term retention in introductory programming courses (Gomez, 2018).",
        citation_marker: "(Gomez, 2018)",
        reference_raw:
          "Gomez, M. (2018). Collaborative learning in computer science education. CS Education Review, 14(2), 77-92.",
        paragraph_index: 1,
      },
      paper_match: {
        reference_raw:
          "Gomez, M. (2018). Collaborative learning in computer science education. CS Education Review, 14(2), 77-92.",
        matched: true,
        match_confidence: 0.79,
        paper: {
          title: "Collaborative learning in computer science education",
          authors: ["M. Gomez"],
          year: 2018,
          doi: "10.1000/cser.2018.077",
          openalex_id: "W200000005",
          venue: "CS Education Review",
          abstract:
            "This article reviews collaborative learning approaches across undergraduate computer science curricula.",
          open_access_url: null,
          full_text_available: false,
        },
        problems: [],
      },
      evidence: {
        sentence_id: "s5",
        evidence: [
          {
            text: "This article reviews collaborative learning approaches across undergraduate computer science curricula.",
            score: 0.61,
            source: "abstract",
          },
        ],
      },
      verdict: {
        sentence_id: "s5",
        label: "CANT_TELL",
        confidence: 0.65,
        evidence_quote:
          "This article reviews collaborative learning approaches across undergraduate computer science curricula.",
        explanation:
          "Only a one-sentence overview abstract is publicly available for this paywalled article, so we cannot verify whether long-term retention improved.",
        reworded_sentence: null,
        judge: "llm",
      },
      verdict_nli: {
        sentence_id: "s5",
        label: "CANT_TELL",
        confidence: 0.62,
        evidence_quote:
          "This article reviews collaborative learning approaches across undergraduate computer science curricula.",
        explanation:
          "Only a brief one-sentence abstract is publicly available for this paywalled paper, so there is not enough evidence to verify long-term retention outcomes.",
        reworded_sentence: null,
        judge: "nli",
      },
      fix: {
        sentence_id: "s5",
        status: "skipped",
        search_query: "",
        alternative_sources: [],
      },
    },
  ],
};
