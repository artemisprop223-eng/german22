"use client";

import { useEffect, useRef, useState } from "react";

import {
  analyzeCustomPhrase,
  type PhraseAnalysisResult,
} from "@/actions/analysis-actions";

type PhraseSelectionInput = {
  phrase: string;
  contextSentence: string;
};

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }

  return "Something went wrong. Please try again.";
}

function getPhraseCacheKey(phrase: string): string {
  return phrase.replace(/\s+/g, " ").trim().toLowerCase();
}

function getAnalysisCacheKey(
  phrase: string,
  contextSentence: string,
): string {
  const normalizedContext = contextSentence
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

  return `${getPhraseCacheKey(phrase)}::${normalizedContext}`;
}

export function useCachedPhraseAnalysis(
  selectedPhrase: PhraseSelectionInput | null,
) {
  const analysisCacheRef = useRef(new Map<string, PhraseAnalysisResult>());
  const inFlightAnalysisRef = useRef(
    new Map<string, Promise<PhraseAnalysisResult>>(),
  );
  const requestIdRef = useRef(0);

  const [analysisResult, setAnalysisResult] = useState<PhraseAnalysisResult | null>(
    null,
  );
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);

  function prepareSelection(phrase: string, contextSentence: string) {
    const cachedResult =
      analysisCacheRef.current.get(
        getAnalysisCacheKey(phrase, contextSentence),
      ) ?? null;

    setAnalysisResult(cachedResult);
    setAnalysisError(null);
    setIsAnalyzing(!cachedResult);
  }

  function clearAnalysis() {
    requestIdRef.current += 1;
    setAnalysisResult(null);
    setAnalysisError(null);
    setIsAnalyzing(false);
  }

  useEffect(() => {
    if (!selectedPhrase) {
      requestIdRef.current += 1;
      return;
    }

    const cacheKey = getAnalysisCacheKey(
      selectedPhrase.phrase,
      selectedPhrase.contextSentence,
    );
    const cachedResult = analysisCacheRef.current.get(cacheKey);

    if (cachedResult) {
      setAnalysisResult(cachedResult);
      setAnalysisError(null);
      setIsAnalyzing(false);
      return;
    }

    let cancelled = false;
    const requestId = ++requestIdRef.current;

    setAnalysisError(null);
    setIsAnalyzing(true);

    const existingRequest = inFlightAnalysisRef.current.get(cacheKey);
    const pendingAnalysis =
      existingRequest ??
      analyzeCustomPhrase(selectedPhrase.phrase, selectedPhrase.contextSentence);

    if (!existingRequest) {
      inFlightAnalysisRef.current.set(cacheKey, pendingAnalysis);
    }

    void pendingAnalysis
      .then((result) => {
        analysisCacheRef.current.set(cacheKey, result);
      })
      .finally(() => {
        if (inFlightAnalysisRef.current.get(cacheKey) === pendingAnalysis) {
          inFlightAnalysisRef.current.delete(cacheKey);
        }
      });

    void pendingAnalysis
      .then((result) => {
        if (cancelled || requestId !== requestIdRef.current) {
          return;
        }

        setAnalysisResult(result);
        setAnalysisError(null);
      })
      .catch((error) => {
        if (cancelled || requestId !== requestIdRef.current) {
          return;
        }

        setAnalysisError(getErrorMessage(error));
      })
      .finally(() => {
        if (cancelled || requestId !== requestIdRef.current) {
          return;
        }

        setIsAnalyzing(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedPhrase]);

  return {
    analysisError,
    analysisResult,
    clearAnalysis,
    isAnalyzing,
    prepareSelection,
  };
}
