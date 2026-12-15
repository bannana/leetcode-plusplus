// Copyright (c) jdneo. All rights reserved.
// Licensed under the MIT license.

import { ConfigurationChangeEvent, Disposable, languages, window, workspace } from "vscode";
import { customCodeLensProvider, CustomCodeLensProvider } from "./CustomCodeLensProvider";

class CodeLensController implements Disposable {
    private internalProvider: CustomCodeLensProvider;
    private registeredProvider: Disposable | undefined;
    private listeners: Disposable[] = [];

    constructor() {
        this.internalProvider = customCodeLensProvider;

        this.listeners.push(
            workspace.onDidChangeConfiguration((event: ConfigurationChangeEvent) => {
                if (event.affectsConfiguration("leetcodepp.editor.shortcuts")) {
                    this.internalProvider.refresh();
                }
            }, this),
            workspace.onDidSaveTextDocument(() => {
                this.internalProvider.refresh();
            }, this),
            window.onDidChangeActiveTextEditor(() => {
                this.internalProvider.refresh();
            }, this)
        );

        this.registeredProvider = languages.registerCodeLensProvider({ scheme: "file" }, this.internalProvider);
    }

    public dispose(): void {
        if (this.registeredProvider) {
            this.registeredProvider.dispose();
        }
        for (const listener of this.listeners) {
            listener.dispose();
        }
        this.listeners = [];
    }
}

export const codeLensController: CodeLensController = new CodeLensController();
