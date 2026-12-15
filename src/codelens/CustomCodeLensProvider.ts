// Copyright (c) jdneo. All rights reserved.
// Copyright (c) 2026 bannana (Leetcode++ Contributors).
// Licensed under the MIT license.

import * as vscode from "vscode";
import { explorerNodeManager } from "../explorer/explorerNodeManager";
import { LeetCodeNode } from "../explorer/LeetCodeNode";
import { getEditorShortcuts } from "../utils/settingUtils";

export class CustomCodeLensProvider implements vscode.CodeLensProvider {

    private onDidChangeCodeLensesEmitter: vscode.EventEmitter<void> = new vscode.EventEmitter<void>();

    get onDidChangeCodeLenses(): vscode.Event<void> {
        return this.onDidChangeCodeLensesEmitter.event;
    }

    public refresh(): void {
        this.onDidChangeCodeLensesEmitter.fire();
    }

    public provideCodeLenses(document: vscode.TextDocument): vscode.ProviderResult<vscode.CodeLens[]> {
        const shortcuts: string[] = getEditorShortcuts();
        if (!shortcuts || shortcuts.length === 0) {
            return [];
        }

        const content: string = document.getText();
        const matchResult: RegExpMatchArray | null = content.match(/@lc\s+app=.*?\bid\s*=\s*(.+?)\s+lang\s*=/);
        if (!matchResult) {
            return [];
        }
        const nodeId: string | undefined = matchResult[1]?.trim();
        let node: LeetCodeNode | undefined;
        if (nodeId) {
            node = explorerNodeManager.getNodeById(nodeId);
        }

        let codeLensLine: number = document.lineCount - 1;
        for (let i: number = document.lineCount - 1; i >= 0; i--) {
            const lineContent: string = document.lineAt(i).text;
            if (lineContent.indexOf("@lc code=end") >= 0) {
                codeLensLine = i;
                break;
            }
        }

        const range: vscode.Range = new vscode.Range(codeLensLine, 0, codeLensLine, 0);
        const codeLens: vscode.CodeLens[] = [];

        // Respect the exact order configured in leetcodepp.editor.shortcuts
        for (const item of shortcuts) {
            switch (item) {
                case "submit":
                    codeLens.push(new vscode.CodeLens(range, {
                        title: "Submit",
                        command: "leetcodepp.submitSolution",
                        arguments: [document.uri],
                    }));
                    break;
                case "test":
                    codeLens.push(new vscode.CodeLens(range, {
                        title: "Test",
                        command: "leetcodepp.testSolution",
                        arguments: [document.uri],
                    }));
                    break;
                case "star":
                    if (node) {
                        codeLens.push(new vscode.CodeLens(range, {
                            title: node.isFavorite ? "Unstar" : "Star",
                            command: node.isFavorite ? "leetcodepp.removeFavorite" : "leetcodepp.addFavorite",
                            arguments: [node],
                        }));
                    }
                    break;
                case "solution":
                    codeLens.push(new vscode.CodeLens(range, {
                        title: "Answer",
                        command: "leetcodepp.showSolution",
                        arguments: [document.uri],
                    }));
                    break;
                case "description":
                    codeLens.push(new vscode.CodeLens(range, {
                        title: "Description",
                        command: "leetcodepp.previewProblem",
                        arguments: [document.uri],
                    }));
                    break;
                default:
                    break;
            }
        }

        return codeLens;
    }
}

export const customCodeLensProvider: CustomCodeLensProvider = new CustomCodeLensProvider();
